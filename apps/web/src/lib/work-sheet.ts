import { LOCALES, type Locale, type WorkDetail, workPath } from "@music/schemas";

/** La ficha de una obra en la web (specs/ficha-pagina.md): buscadores y formato de los datos. */

export interface SheetIndexing extends Record<Locale, boolean> {
  /** Los `hreflang`: solo las versiones indexables, y el castellano por defecto. */
  languages: Partial<Record<Locale | "x-default", string>>;
}

/**
 * Una ficha hecha se indexa en castellano; en catalán, solo si tiene traducción. Sin ficha, pendiente
 * o sin traducir, la página pide no indexarse.
 */
export function sheetIndexing(details: Record<Locale, WorkDetail>): SheetIndexing {
  const indexable = (locale: Locale) => {
    const sheet = details[locale].sheet;
    return details[locale].sheetStatus === "READY" && sheet !== null && sheet.locale === locale;
  };
  const result: SheetIndexing = { es: indexable("es"), ca: indexable("ca"), languages: {} };
  for (const locale of LOCALES) {
    if (!result[locale]) continue;
    const work = details[locale];
    result.languages[locale] = workPath(locale, work.slugs[locale], work.code);
  }
  if (result.languages.es) result.languages["x-default"] = result.languages.es;
  return result;
}

const DESCRIPTION_LENGTH = 160;

/**
 * La descripción para los buscadores: título, compositor y la primera afirmación de «La obra».
 * `by` es el texto traducido con `{composer}`.
 */
export function sheetDescription(work: WorkDetail, by: string): string | undefined {
  const claim = work.sheet?.about?.parts[0]?.paragraphs[0]?.claims[0]?.text;
  if (claim === undefined) return undefined;
  const text = `${work.title}, ${by.replace("{composer}", work.composer.name)}. ${claim}`;
  return text.length <= DESCRIPTION_LENGTH
    ? text
    : `${text.slice(0, DESCRIPTION_LENGTH - 1).trimEnd()}…`;
}

/** Los años, sin separador de miles. Dos iguales son uno. */
export function formatYears(years: { from: number; to: number | null }, locale: Locale): string {
  const year = new Intl.NumberFormat(locale, { useGrouping: false }).format;
  return years.to === null || years.to === years.from
    ? year(years.from)
    : `${year(years.from)}–${year(years.to)}`;
}

/** Una fecha con la precisión que da la fuente: año, mes y año, o fecha completa. */
export function formatFactDate(date: string, locale: Locale): string {
  const [year, month, day] = date.split("-").map(Number) as [number, number?, number?];
  if (month === undefined)
    return new Intl.NumberFormat(locale, { useGrouping: false }).format(year);
  const value = new Date(Date.UTC(year, month - 1, day ?? 1));
  return new Intl.DateTimeFormat(locale, {
    timeZone: "UTC",
    year: "numeric",
    month: "long",
    ...(day === undefined ? {} : { day: "numeric" }),
  }).format(value);
}
