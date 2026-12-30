import { commonsFileFromUri } from "./portraits.js";
import { type SparqlRow, type WikimediaClient, entityId, wikidataYear } from "./sources.js";
import {
  type CatalogKey,
  CATALOG_PREFIXES,
  normalizeNumber,
  wikidataCodeNumber,
} from "./work-linking.js";

/**
 * Lo que catalog:refresh pide a Wikidata: los datos de cada compositor enlazado y sus obras, con
 * sus nombres y sus números de catálogo. Las consultas van por grupos pequeños para no pasar del
 * tiempo de consulta que Wikidata permite.
 */

/**
 * Tipos de elemento que cuentan como obra. P86 (compositor) también se pone en películas,
 * producciones y discos: esos no entran, ni para enlazar ni como obras nuevas.
 */
export const WORK_TYPES = [
  "Q105543609", // obra musical
  "Q58483083", // obra dramático-musical: óperas, zarzuelas
  "Q114586269", // obra lírico-musical
  "Q15079786", // ballet
  "Q856713", // himno cristiano
  "Q194172", // nocturno
  "Q1352567", // misa breve
  "Q115473170", // grupo de obras musicales
] as const;

export interface ComposerInfo {
  wikidataId: string;
  labelEn: string | null;
  labelEs: string | null;
  labelCa: string | null;
  birthYears: number[];
  deathYears: number[];
  /** El retrato que indica Wikidata (P18): el nombre del archivo en Commons. */
  image: string | null;
}

export interface WorkInfo {
  wikidataId: string;
  composerId: string;
  labelEn: string | null;
  labelEs: string | null;
  labelCa: string | null;
  codes: Map<CatalogKey, Set<string>>;
  /** Instrumentación (P870), tal cual: se traduce a la plantilla al cargar (specs/facetas.md). */
  instrumentation: string[];
}

const COMPOSERS_PER_QUERY = 100;
const WORKS_COMPOSERS_PER_QUERY = 8;

const values = (ids: string[]) => ids.map((id) => `wd:${id}`).join(" ");
const label = (variable: string, language: string) =>
  `OPTIONAL { ?item rdfs:label ?${variable} FILTER(LANG(?${variable}) = "${language}") }`;

export function composerInfoQuery(ids: string[]): string {
  return `SELECT ?item ?en ?es ?ca ?birth ?death ?image WHERE {
  VALUES ?item { ${values(ids)} }
  ${label("en", "en")}
  ${label("es", "es")}
  ${label("ca", "ca")}
  OPTIONAL { ?item wdt:P569 ?birth }
  OPTIONAL { ?item wdt:P570 ?death }
  OPTIONAL { ?item wdt:P18 ?image }
}`;
}

const workFilter = `?item wdt:P86 ?composer; wdt:P31 ?type. VALUES ?type { ${WORK_TYPES.map((id) => `wd:${id}`).join(" ")} }`;

export function workLabelsQuery(composerIds: string[]): string {
  return `SELECT DISTINCT ?item ?composer ?en ?es ?ca WHERE {
  VALUES ?composer { ${values(composerIds)} }
  ${workFilter}
  ${label("en", "en")}
  ${label("es", "es")}
  ${label("ca", "ca")}
}`;
}

export function workCodesQuery(composerIds: string[]): string {
  return `SELECT DISTINCT ?item ?code ?catalog WHERE {
  VALUES ?composer { ${values(composerIds)} }
  ${workFilter}
  ?item p:P528 ?statement. ?statement ps:P528 ?code; pq:P972 ?catalog.
}`;
}

export function workOpusQuery(composerIds: string[]): string {
  return `SELECT DISTINCT ?item ?opus WHERE {
  VALUES ?composer { ${values(composerIds)} }
  ${workFilter}
  ?item wdt:P10855 ?opus.
}`;
}

/** La instrumentación de las obras (specs/facetas.md, «De dónde sale cada faceta»). */
export function workInstrumentationQuery(composerIds: string[]): string {
  return `SELECT DISTINCT ?item ?instrument WHERE {
  VALUES ?composer { ${values(composerIds)} }
  ${workFilter}
  ?item wdt:P870 ?instrument.
}`;
}

/** El primer valor de cada idioma: Wikidata da uno por idioma, pero las filas se repiten. */
export function parseComposerInfo(rows: SparqlRow[]): Map<string, ComposerInfo> {
  const result = new Map<string, ComposerInfo>();
  for (const row of rows) {
    const id = row.item === undefined ? null : entityId(row.item);
    if (id === null) continue;
    const info = result.get(id) ?? {
      wikidataId: id,
      labelEn: null,
      labelEs: null,
      labelCa: null,
      birthYears: [],
      deathYears: [],
      image: null,
    };
    info.labelEn ??= row.en ?? null;
    info.labelEs ??= row.es ?? null;
    info.labelCa ??= row.ca ?? null;
    info.image ??= row.image === undefined ? null : commonsFileFromUri(row.image);
    pushYear(info.birthYears, row.birth);
    pushYear(info.deathYears, row.death);
    result.set(id, info);
  }
  return result;
}

function pushYear(years: number[], date: string | undefined): void {
  const year = date === undefined ? null : wikidataYear(date);
  if (year !== null && !years.includes(year)) years.push(year);
}

/** Junta nombres, códigos y opus en una obra por elemento, agrupadas por compositor. */
export function parseWorks(
  labelRows: SparqlRow[],
  codeRows: SparqlRow[],
  opusRows: SparqlRow[],
  instrumentRows: SparqlRow[],
): Map<string, WorkInfo[]> {
  const works = new Map<string, WorkInfo>();
  const byComposer = new Map<string, WorkInfo[]>();
  /** Una obra con dos compositores aparece dos veces: una por cada uno. */
  const byId = new Map<string, WorkInfo[]>();
  for (const row of labelRows) {
    const id = row.item === undefined ? null : entityId(row.item);
    const composer = row.composer === undefined ? null : entityId(row.composer);
    if (id === null || composer === null) continue;
    let work = works.get(`${composer}/${id}`);
    if (work === undefined) {
      work = {
        wikidataId: id,
        composerId: composer,
        labelEn: null,
        labelEs: null,
        labelCa: null,
        codes: new Map(),
        instrumentation: [],
      };
      works.set(`${composer}/${id}`, work);
      byComposer.set(composer, [...(byComposer.get(composer) ?? []), work]);
      byId.set(id, [...(byId.get(id) ?? []), work]);
    }
    work.labelEn ??= row.en ?? null;
    work.labelEs ??= row.es ?? null;
    work.labelCa ??= row.ca ?? null;
  }
  const knownCatalogs = new Set(Object.values(CATALOG_PREFIXES).flat());
  const addCode = (id: string, catalog: CatalogKey, number: string) => {
    for (const work of byId.get(id) ?? []) {
      const set = work.codes.get(catalog) ?? new Set<string>();
      set.add(number);
      work.codes.set(catalog, set);
    }
  };
  for (const row of codeRows) {
    const id = row.item === undefined ? null : entityId(row.item);
    const catalog = row.catalog === undefined ? null : entityId(row.catalog);
    if (id === null || catalog === null || row.code === undefined) continue;
    if (!knownCatalogs.has(catalog as CatalogKey)) continue;
    addCode(id, catalog as CatalogKey, wikidataCodeNumber(row.code));
  }
  for (const row of opusRows) {
    const id = row.item === undefined ? null : entityId(row.item);
    if (id === null || row.opus === undefined) continue;
    addCode(id, "OPUS", normalizeNumber(row.opus));
  }
  for (const row of instrumentRows) {
    const id = row.item === undefined ? null : entityId(row.item);
    const instrument = row.instrument === undefined ? null : entityId(row.instrument);
    if (id === null || instrument === null) continue;
    for (const work of byId.get(id) ?? []) {
      if (!work.instrumentation.includes(instrument)) work.instrumentation.push(instrument);
    }
  }
  return byComposer;
}

export async function fetchComposerInfo(
  wikimedia: Pick<WikimediaClient, "sparql">,
  ids: string[],
): Promise<Map<string, ComposerInfo>> {
  const result = new Map<string, ComposerInfo>();
  for (let i = 0; i < ids.length; i += COMPOSERS_PER_QUERY) {
    const rows = await wikimedia.sparql(composerInfoQuery(ids.slice(i, i + COMPOSERS_PER_QUERY)));
    for (const [id, info] of parseComposerInfo(rows)) result.set(id, info);
  }
  return result;
}

export async function fetchWorks(
  wikimedia: Pick<WikimediaClient, "sparql">,
  composerIds: string[],
  onProgress: (done: number, total: number) => void = () => {},
): Promise<Map<string, WorkInfo[]>> {
  const result = new Map<string, WorkInfo[]>();
  for (let i = 0; i < composerIds.length; i += WORKS_COMPOSERS_PER_QUERY) {
    const group = composerIds.slice(i, i + WORKS_COMPOSERS_PER_QUERY);
    const labels = await wikimedia.sparql(workLabelsQuery(group));
    const codes = await wikimedia.sparql(workCodesQuery(group));
    const opus = await wikimedia.sparql(workOpusQuery(group));
    const instruments = await wikimedia.sparql(workInstrumentationQuery(group));
    for (const [composer, works] of parseWorks(labels, codes, opus, instruments)) {
      result.set(composer, works);
    }
    onProgress(Math.min(i + group.length, composerIds.length), composerIds.length);
  }
  return result;
}
