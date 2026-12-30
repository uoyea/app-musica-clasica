import { CATALOG_PREFIXES, normalizeNumber } from "../catalog/work-linking.js";

/**
 * Cómo se comparan los textos de la búsqueda (F-02): lo guardado en search_names y lo que se busca
 * pasan por la misma normalización, así «Sinfonía n.º 5» y «la quinta» se encuentran.
 */

/** Del 1 al 10, en castellano, catalán e inglés, ya sin acentos. */
const NUMBER_WORDS: Record<string, number> = {};
const addNumbers = (words: string[][]) =>
  words.forEach((forms, index) => forms.forEach((word) => (NUMBER_WORDS[word] = index + 1)));
addNumbers([
  ["primera", "primero", "primer", "first"],
  ["segunda", "segundo", "segona", "segon", "second"],
  ["tercera", "tercero", "tercer", "third"],
  ["cuarta", "cuarto", "quarta", "quart", "fourth"],
  ["quinta", "quinto", "cinquena", "cinque", "fifth"],
  ["sexta", "sexto", "sisena", "sise", "sixth"],
  ["septima", "septimo", "setena", "sete", "seventh"],
  ["octava", "octavo", "vuitena", "vuite", "eighth"],
  ["novena", "noveno", "nove", "ninth"],
  ["decima", "decimo", "desena", "dese", "tenth"],
]);

/** Las palabras que no cuentan: no hace falta que estén, pero ayudan a ordenar si están. */
const STOP_WORDS = new Set([
  "la",
  "el",
  "los",
  "las",
  "lo",
  "de",
  "del",
  "y",
  "en",
  "para",
  "con",
  "por",
  "un",
  "una",
  "al",
  "els",
  "les",
  "l",
  "d",
  "dels",
  "i",
  "per",
  "amb",
  "a",
  "the",
  "of",
  "in",
  "and",
  "for",
  "an",
  "with",
]);

/** Sin acentos ni mayúsculas, con los números en cifras y solo letras y números. */
export function normalizeSearchText(text: string): string {
  return (
    text
      .normalize("NFD")
      .replace(/\p{M}/gu, "")
      .toLowerCase()
      // «5ª», «5º», «5.º»: el número.
      .replace(/(\d+)\s*\.?\s*[ªº°]/g, "$1")
      // «n.º 5», «nº5», «núm. 5», «num 5», «no. 5»: el número.
      .replace(/\b(?:n\s*\.?\s*[º°]|num\b\.?|no\b\.?)\s*(?=\d)/g, " ")
      .replace(/[^\p{L}\p{N}]+/gu, " ")
      .split(" ")
      .filter(Boolean)
      .map((word) => (word in NUMBER_WORDS ? String(NUMBER_WORDS[word]) : word))
      .join(" ")
  );
}

const PREFIXES = Object.keys(CATALOG_PREFIXES)
  .sort((a, b) => b.length - a.length)
  .join("|");
const CATALOG_NUMBER = new RegExp(
  `(?:^|[^\\p{L}\\p{N}])(${PREFIXES}|opus)\\s*\\.?\\s*((?:\\d|[ivxlc]{1,6}\\s*[.:\\s]\\s*\\d)[\\w.:/-]*)(?:\\s*,?\\s*no\\s*\\.?\\s*(\\d{1,4}[a-z]?))?`,
  "giu",
);

/**
 * Los números de catálogo de un texto, ya normalizados: «BWV.1007» → «bwv 1007», «KV 626» →
 * «k 626», «op. 27 no. 2» → «op 27/2» y también «op 27».
 */
export function catalogNumbers(text: string): string[] {
  const found = new Set<string>();
  for (const match of text.normalize("NFKC").matchAll(CATALOG_NUMBER)) {
    const [, rawPrefix, rawNumber, subNumber] = match;
    const upper = rawPrefix!.toUpperCase();
    const prefix = upper === "OPUS" ? "op" : upper === "KV" ? "k" : upper.toLowerCase();
    const raw = rawNumber!.replace(/[.,;:/-]+$/, "");
    // Hoboken va con números romanos: «Hob.XVI:52» → «xvi 52».
    const roman = /^([ivxlc]{1,6})\s*[.:\s]\s*(\d[\w]*)/i.exec(raw);
    const number = (
      roman ? `${roman[1]} ${roman[2]}` : normalizeNumber(raw.replace(/\s+/g, ""))
    ).toLowerCase();
    if (number === "") continue;
    found.add(`${prefix} ${number}`);
    if (prefix === "op" && subNumber !== undefined) found.add(`op ${number}/${subNumber}`);
  }
  return [...found];
}

export interface ParsedQuery {
  /** Las palabras que tienen que estar. */
  required: string[];
  /** Las que no cuentan, por si ayudan a ordenar. */
  optional: string[];
  catalogNumbers: string[];
  normalized: string;
}

/** Hasta 10 palabras: más no ayudan a encontrar y alargan la consulta. */
const MAX_WORDS = 10;

/** Si el texto solo tiene palabras que no cuentan («para y del»), o nada. */
export function onlyStopWords(query: string): boolean {
  return normalizeSearchText(query)
    .split(" ")
    .filter(Boolean)
    .every((word) => STOP_WORDS.has(word));
}

export function parseQuery(query: string): ParsedQuery {
  const normalized = normalizeSearchText(query);
  const words = [...new Set(normalized.split(" ").filter(Boolean))].slice(0, MAX_WORDS);
  const required = words.filter((word) => !STOP_WORDS.has(word));
  return {
    // Si todo son palabras vacías («la la»), se buscan tal cual.
    required: required.length > 0 ? required : words,
    optional: required.length > 0 ? words.filter((word) => STOP_WORDS.has(word)) : [],
    catalogNumbers: catalogNumbers(query),
    normalized,
  };
}
