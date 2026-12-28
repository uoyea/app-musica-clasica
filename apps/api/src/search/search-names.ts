import { randomInt } from "node:crypto";
import { SHORT_CODE_LENGTH } from "@music/schemas";
import { catalogNumbers, normalizeSearchText } from "./search-text.js";

/** Los nombres por los que se encuentra cada obra y cada compositor (F-02, tabla search_names). */

export type SearchNameSource = "ORIGINAL" | "WIKIDATA" | "RULES" | "MANUAL" | "CATALOG";

export interface SearchNameData {
  locale: string | null;
  name: string;
  normalizedName: string;
  source: SearchNameSource;
}

const MAX_NAME = 300;

/** Sin repetir el mismo texto normalizado: el primero que llega se queda. */
function unique(names: SearchNameData[]): SearchNameData[] {
  const seen = new Set<string>();
  return names.filter((entry) => {
    const key = `${entry.source === "CATALOG"}|${entry.normalizedName}`;
    if (entry.normalizedName === "" || seen.has(key)) return false;
    seen.add(key);
    return true;
  });
}

const named = (locale: string | null, name: string, source: SearchNameSource): SearchNameData => ({
  locale,
  name: name.slice(0, MAX_NAME),
  normalizedName: normalizeSearchText(name).slice(0, MAX_NAME),
  source,
});

export interface WorkNames {
  title: string;
  titleEs: string;
  titleEsSource: SearchNameSource;
  titleCa: string;
  titleCaSource: SearchNameSource;
}

/** El título original, los traducidos y los números de catálogo que aparecen en ellos. */
export function workSearchNames(work: WorkNames): SearchNameData[] {
  const titles = [
    named(null, work.title, "ORIGINAL"),
    named("es", work.titleEs, work.titleEsSource),
    named("ca", work.titleCa, work.titleCaSource),
  ];
  const codes = new Set([work.title, work.titleEs, work.titleCa].flatMap(catalogNumbers));
  return unique([
    ...titles,
    ...[...codes].map((code) => ({
      locale: null,
      name: code,
      normalizedName: code,
      source: "CATALOG" as const,
    })),
  ]);
}

export interface ComposerNames {
  name: string;
  nameEs: string;
  nameCa: string;
}

/** Su nombre en la fuente y en cada idioma. Los traducidos salen de Wikidata (precarga). */
export function composerSearchNames(composer: ComposerNames): SearchNameData[] {
  return unique([
    named(null, composer.name, "ORIGINAL"),
    named("es", composer.nameEs, "WIKIDATA"),
    named("ca", composer.nameCa, "WIKIDATA"),
  ]);
}

const ALPHABET = "abcdefghijklmnopqrstuvwxyz0123456789";

/** Un código corto que no esté en `taken`, que se actualiza con él. */
export function newShortCode(taken: Set<string>): string {
  for (;;) {
    let code = "";
    for (let i = 0; i < SHORT_CODE_LENGTH; i++) code += ALPHABET[randomInt(ALPHABET.length)];
    if (!taken.has(code)) {
      taken.add(code);
      return code;
    }
  }
}
