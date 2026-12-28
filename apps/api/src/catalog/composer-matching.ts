import type { ComposerMatch, OpenOpusComposer } from "./catalog.schemas.js";
import {
  type OpenOpusClient,
  type Rejected,
  type SparqlRow,
  type WikimediaClient,
  entityId,
  sparqlString,
  wikidataYear,
} from "./sources.js";

/**
 * catalog:match-composers (specs/precarga-catalogo.md, «Identidad y duplicados»). Propone el
 * elemento de Wikidata de cada compositor de Open Opus: personas compositoras con el mismo nombre
 * y los mismos años de nacimiento y de muerte. Solo lo enlaza si es la única candidata. Los que
 * ya están en la lista no se tocan nunca.
 */

/** Una persona compositora de Wikidata con ese nombre, con todos los años que Wikidata le da. */
export interface NameCandidate {
  wikidataId: string;
  birthYears: number[];
  deathYears: number[];
}

export interface Hint {
  id: string | null;
  text: string;
}

export interface MatchReport {
  list: ComposerMatch[];
  added: ComposerMatch[];
  /** Los que hay que revisar a mano, con pistas para hacerlo. */
  pending: Array<{ entry: ComposerMatch; hints: Hint[] }>;
  /** En la lista, pero ya no en Open Opus. No se borran. */
  missing: ComposerMatch[];
  rejected: Rejected[];
}

const NAMES_PER_QUERY = 50;
const COMPOSER = "wd:Q36834";
const HUMAN = "wd:Q5";

/** Personas compositoras cuyo nombre o alias en inglés es exactamente uno de `names`. */
export function composerCandidatesQuery(names: string[]): string {
  const values = names.map((name) => sparqlString(name, "en")).join(" ");
  return `SELECT ?name ?item ?birth ?death WHERE {
  VALUES ?name { ${values} }
  { ?item rdfs:label ?name } UNION { ?item skos:altLabel ?name }
  ?item wdt:P31 ${HUMAN}; wdt:P106 ${COMPOSER}.
  OPTIONAL { ?item wdt:P569 ?birth }
  OPTIONAL { ?item wdt:P570 ?death }
}`;
}

/** Agrupa las filas por nombre y por elemento, juntando todos sus años. */
export function groupCandidates(rows: SparqlRow[]): Map<string, NameCandidate[]> {
  const byName = new Map<string, Map<string, NameCandidate>>();
  for (const row of rows) {
    const id = row.item === undefined ? null : entityId(row.item);
    if (row.name === undefined || id === null) continue;
    const items = byName.get(row.name) ?? new Map<string, NameCandidate>();
    byName.set(row.name, items);
    const candidate = items.get(id) ?? { wikidataId: id, birthYears: [], deathYears: [] };
    items.set(id, candidate);
    addYear(candidate.birthYears, row.birth);
    addYear(candidate.deathYears, row.death);
  }
  return new Map([...byName].map(([name, items]) => [name, [...items.values()]]));
}

function addYear(years: number[], date: string | undefined): void {
  const year = date === undefined ? null : wikidataYear(date);
  if (year !== null && !years.includes(year)) years.push(year);
}

/** ¿Tiene esta candidata los mismos años? Un compositor vivo no puede tener fecha de muerte. */
export function sameYears(composer: OpenOpusComposer, candidate: NameCandidate): boolean {
  if (composer.birth === null || !candidate.birthYears.includes(composer.birth)) return false;
  return composer.death === null
    ? candidate.deathYears.length === 0
    : candidate.deathYears.includes(composer.death);
}

/** La propuesta para un compositor nuevo en la lista. */
export function proposeMatch(
  composer: OpenOpusComposer,
  candidates: NameCandidate[],
  searchHits: string[] = [],
): ComposerMatch {
  const base = {
    openOpusId: composer.id,
    name: composer.complete_name,
    birthYear: composer.birth,
    deathYear: composer.death,
  };
  const matching = candidates.filter((candidate) => sameYears(composer, candidate));
  if (matching.length === 1) {
    const id = matching[0]!.wikidataId;
    return { ...base, status: "MATCHED", wikidataId: id, candidates: [id] };
  }
  const byName = candidates.map((candidate) => candidate.wikidataId);
  return {
    ...base,
    status: "PENDING",
    wikidataId: null,
    candidates: (byName.length > 0 ? byName : searchHits).slice(0, 20),
  };
}

/** Añade los nuevos y deja como están los que ya estaban. Ordenada por id de Open Opus. */
export function mergeMatches(
  existing: ComposerMatch[],
  proposals: ComposerMatch[],
): ComposerMatch[] {
  const known = new Set(existing.map((entry) => entry.openOpusId));
  const added = proposals.filter((entry) => !known.has(entry.openOpusId));
  return [...existing, ...added].sort((a, b) => Number(a.openOpusId) - Number(b.openOpusId));
}

export async function matchComposers(deps: {
  openOpus: Pick<OpenOpusClient, "composers">;
  wikimedia: Pick<WikimediaClient, "sparql" | "search">;
  existing: ComposerMatch[];
}): Promise<MatchReport> {
  const { valid: composers, rejected } = await deps.openOpus.composers();
  const known = new Set(deps.existing.map((entry) => entry.openOpusId));
  const fresh = composers.filter((composer) => !known.has(composer.id));

  const candidates = new Map<string, NameCandidate[]>();
  for (let i = 0; i < fresh.length; i += NAMES_PER_QUERY) {
    const names = fresh.slice(i, i + NAMES_PER_QUERY).map((composer) => composer.complete_name);
    const rows = await deps.wikimedia.sparql(composerCandidatesQuery(names));
    for (const [name, found] of groupCandidates(rows)) candidates.set(name, found);
  }

  const added: ComposerMatch[] = [];
  const pending: MatchReport["pending"] = [];
  for (const composer of fresh) {
    const byName = candidates.get(composer.complete_name) ?? [];
    if (byName.length > 0) {
      const entry = proposeMatch(composer, byName);
      added.push(entry);
      if (entry.status === "PENDING") {
        pending.push({ entry, hints: byName.map(describeCandidate) });
      }
      continue;
    }
    // Ni siquiera el nombre coincide: el buscador de Wikidata da pistas para revisarlo. Si no
    // responde, queda pendiente igual, sin pistas: no hacen falta para enlazar.
    let hits: Awaited<ReturnType<typeof deps.wikimedia.search>> = [];
    let failure: string | null = null;
    try {
      hits = await deps.wikimedia.search(composer.complete_name);
    } catch (error) {
      failure = error instanceof Error ? error.message : String(error);
    }
    const entry = proposeMatch(
      composer,
      [],
      hits.map((hit) => hit.id),
    );
    added.push(entry);
    pending.push({
      entry,
      hints:
        failure === null
          ? hits.map((hit) => ({ id: hit.id, text: `${hit.label}: ${hit.description}` }))
          : [{ id: null, text: failure }],
    });
  }

  const inOpenOpus = new Set(composers.map((composer) => composer.id));
  return {
    list: mergeMatches(deps.existing, added),
    added,
    pending,
    missing: deps.existing.filter((entry) => !inOpenOpus.has(entry.openOpusId)),
    rejected,
  };
}

function describeCandidate(candidate: NameCandidate): Hint {
  const years = (list: number[]) => (list.length === 0 ? "?" : list.join("/"));
  return {
    id: candidate.wikidataId,
    text: `mismo nombre, nacido en ${years(candidate.birthYears)}, muerto en ${years(candidate.deathYears)}`,
  };
}
