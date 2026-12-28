/**
 * Enlace de las obras de Open Opus con Wikidata (specs/precarga-catalogo.md, «Identidad y
 * duplicados»). Una obra se enlaza solo si es del mismo compositor y, además, coincide el número
 * de catálogo o el título completo, y hay una única candidata. Si dos obras de Open Opus apuntan
 * a la misma de Wikidata, no se enlaza ninguna: mejor sin enlazar que mal enlazada.
 */

/** Un catálogo: el opus (propiedad P10855) o uno de los elementos de catálogo de Wikidata. */
export type CatalogKey = "OPUS" | `Q${number}`;

/**
 * Qué catálogos de Wikidata corresponden a cada prefijo de Open Opus. Una misma letra puede ser
 * dos catálogos (K. es el Köchel en Mozart y el Kirkpatrick en Scarlatti): como solo se comparan
 * obras del mismo compositor, no se mezclan. Un prefijo que no está aquí no sirve para enlazar.
 */
export const CATALOG_PREFIXES: Record<string, readonly CatalogKey[]> = {
  OP: ["OPUS"],
  BWV: ["Q214203"],
  K: ["Q162478", "Q22338962", "Q22340538", "Q65965844"],
  KV: ["Q162478", "Q22338962", "Q22340538"],
  RV: ["Q209201"],
  D: ["Q1201890"],
  HOB: ["Q739093"],
  HWV: ["Q847730"],
  TWV: ["Q164058"],
  WQ: ["Q2594282"],
  L: ["Q71107575", "Q29054076"],
  S: ["Q105682079"],
  TRV: ["Q26160369"],
  AV: ["Q26160336"],
  WWV: ["Q1848070"],
  H: ["Q18020646", "Q141568820"],
  B: ["Q59958044", "Q16749676"],
  BUXWV: ["Q1018301"],
  SZ: ["Q1676654"],
  WAB: ["Q105605621"],
  SV: ["Q1730878"],
  MWV: ["Q25458"],
  J: ["Q101421723"],
  MS: ["Q3762898"],
  RCT: ["Q47010769"],
};

/** Una obra de Wikidata de un compositor, con sus números de catálogo ya normalizados. */
export interface WikidataWork {
  wikidataId: string;
  /** El nombre en inglés, para comparar títulos completos. */
  labelEn: string | null;
  /** Por catálogo, sus números normalizados. */
  codes: Map<CatalogKey, Set<string>>;
}

export interface OpenOpusWorkToLink {
  openOpusId: string;
  title: string;
}

/** «27, No. 2», «27 no. 2», «27/2» → «27/2»; «XVI:52» → «XVI:52»; «B‑Inc 1» → «B-INC1». */
export function normalizeNumber(value: string): string {
  return value
    .normalize("NFKC")
    .replace(/[‐‑‒–—]/g, "-")
    .toUpperCase()
    .replace(/,?\s*NO\.?\s*/g, "/")
    .replace(/\s+/g, "")
    .replace(/\.$/, "");
}

/**
 * El número de un código de Wikidata sin el prefijo que a veces lleva: «RV 718» → «718»,
 * «Hob. XVI:52» → «XVI:52». Un número romano de Hoboken («XXVIII:7») no es un prefijo.
 */
export function wikidataCodeNumber(code: string): string {
  const value = code.normalize("NFKC").trim();
  if (/^[IVXLC]+[:.]\d/.test(value)) return normalizeNumber(value);
  return normalizeNumber(value.replace(/^[A-Za-z]{1,6}\.?\s?(?=\d|[IVXLC]+[:.]\d)/, ""));
}

const PREFIX =
  /(?:^|[\s,(])(op|Op|[A-Z][A-Za-z]{0,5})\.?\s?((?:\d|[IVXLC]{1,6}[.:]\d)[\w.:/-]*)(?:,?\s*no\.\s*(\d{1,4}[a-z]?))?/g;

/** Los números de catálogo que aparecen en un título de Open Opus, por catálogo. */
export function catalogCodesInTitle(title: string): Map<CatalogKey, Set<string>> {
  const codes = new Map<CatalogKey, Set<string>>();
  for (const match of title.matchAll(PREFIX)) {
    const [, prefix, number, subNumber] = match;
    const catalogs = CATALOG_PREFIXES[prefix!.toUpperCase()];
    if (catalogs === undefined) continue;
    // El «no.» que sigue a un opus es parte de él (op. 27 no. 2); en otros catálogos, no.
    const value =
      catalogs.includes("OPUS") && subNumber !== undefined ? `${number}/${subNumber}` : number!;
    for (const catalog of catalogs) {
      const set = codes.get(catalog) ?? new Set<string>();
      set.add(normalizeNumber(value));
      codes.set(catalog, set);
    }
  }
  return codes;
}

/** Para comparar títulos completos: sin mayúsculas, espacios de más ni comillas distintas. */
export function normalizeTitle(title: string): string {
  return title
    .normalize("NFKC")
    .toLowerCase()
    .replace(/[“”«»„]/g, '"')
    .replace(/[‘’]/g, "'")
    .replace(/[‐‑‒–—]/g, "-")
    .replace(/\s+/g, " ")
    .trim();
}

/** Las candidatas de Wikidata para una obra de Open Opus, del mismo compositor. */
export function candidatesFor(work: OpenOpusWorkToLink, wikidataWorks: WikidataWork[]): string[] {
  const codes = catalogCodesInTitle(work.title);
  const title = normalizeTitle(work.title);
  const found = new Set<string>();
  for (const candidate of wikidataWorks) {
    const sameTitle = candidate.labelEn !== null && normalizeTitle(candidate.labelEn) === title;
    const sameCode = [...codes].some(([catalog, numbers]) =>
      [...numbers].some((number) => candidate.codes.get(catalog)?.has(number) ?? false),
    );
    if (sameTitle || sameCode) found.add(candidate.wikidataId);
  }
  return [...found];
}

/**
 * Enlaza las obras de un compositor. Devuelve el id de Wikidata de cada obra de Open Opus que
 * queda enlazada.
 */
export function linkWorks(
  works: OpenOpusWorkToLink[],
  wikidataWorks: WikidataWork[],
): Map<string, string> {
  const proposed = new Map<string, string>();
  for (const work of works) {
    const candidates = candidatesFor(work, wikidataWorks);
    if (candidates.length === 1) proposed.set(work.openOpusId, candidates[0]!);
  }
  // Dos obras de Open Opus que apuntan a la misma: ninguna se enlaza.
  const uses = new Map<string, number>();
  for (const target of proposed.values()) uses.set(target, (uses.get(target) ?? 0) + 1);
  return new Map([...proposed].filter(([, target]) => uses.get(target) === 1));
}
