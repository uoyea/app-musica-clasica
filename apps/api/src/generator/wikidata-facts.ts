import type { Labels, VerifiedFactValue } from "@music/schemas";
import { z } from "zod";
import { CatalogHttpError, PoliteHttp } from "../catalog/polite-http.js";

/**
 * Datos básicos de una obra en Wikidata (F-03). Correspondencia acordada con el autor el
 * 2026-12-30: año P571 (con fecha temprana y tardía), estreno P1191 y P4647, tonalidad P826,
 * instrumentos P870, movimientos P527 ordenados por P1545 y duración P2047.
 */

const SnakSchema = z.object({ snaktype: z.string(), datavalue: z.unknown().optional() });
const ClaimSchema = z.object({
  mainsnak: SnakSchema,
  qualifiers: z.record(z.string(), z.array(SnakSchema)).optional(),
  rank: z.string(),
});
export type RawClaim = z.infer<typeof ClaimSchema>;

const EntitiesSchema = z.object({
  entities: z.record(
    z.string(),
    z.object({
      id: z.string(),
      missing: z.unknown().optional(),
      labels: z.record(z.string(), z.object({ value: z.string() })).optional(),
      claims: z.record(z.string(), z.array(ClaimSchema)).optional(),
    }),
  ),
});

const TimeSchema = z.object({ value: z.object({ time: z.string(), precision: z.number().int() }) });
const ItemSchema = z.object({ value: z.object({ id: z.string().regex(/^Q\d+$/) }) });
const QuantitySchema = z.object({ value: z.object({ amount: z.string(), unit: z.string() }) });
const StringSchema = z.object({ value: z.string() });

const LABEL_LANGUAGES = ["es", "ca", "en"] as const;
const MAX_IDS_PER_CALL = 50;
const MAX_ITEMS = 50;
/** Unidades de P2047, en minutos. */
const MINUTES_PER_UNIT: Record<string, number> = {
  Q7727: 1, // minuto
  Q11574: 1 / 60, // segundo
  Q25235: 60, // hora
};

/** Lo que necesita la API de Wikidata: así los tests usan una versión falsa. */
export interface WikidataFactsApi {
  getClaims(id: string): Promise<Record<string, RawClaim[]> | null>;
  getLabels(ids: readonly string[]): Promise<Map<string, Labels>>;
}

export interface WorkFactsFromWikidata {
  facts: VerifiedFactValue[];
  movements: { position: number; title: Labels }[];
}

export const wikidataUrl = (id: string) => `https://www.wikidata.org/wiki/${id}`;

/** Busca los datos de una obra. Sin conexión, lanza un error: la obra vuelve a la cola. */
export async function fetchWorkFacts(
  api: WikidataFactsApi,
  workId: string,
): Promise<WorkFactsFromWikidata> {
  const claims = await api.getClaims(workId);
  if (claims === null) return { facts: [], movements: [] };
  const items = new Set<string>();
  for (const property of ["P4647", "P826", "P870", "P527"]) {
    for (const claim of usable(claims[property])) {
      const id = item(claim.mainsnak.datavalue);
      if (id !== null) items.add(id);
    }
  }
  const labels = items.size === 0 ? new Map<string, Labels>() : await api.getLabels([...items]);
  return parseWorkFacts(claims, labels);
}

/** De los valores de Wikidata a los datos de la ficha. Lo que no se entiende se ignora. */
export function parseWorkFacts(
  claims: Record<string, RawClaim[]>,
  labels: Map<string, Labels>,
): WorkFactsFromWikidata {
  const facts: VerifiedFactValue[] = [];
  const labelled = (id: string) => ({ qid: id, labels: labels.get(id) ?? {} });

  const year = yearOf(best(claims.P571));
  if (year !== null) facts.push({ kind: "YEAR", ...year });

  const premiere = best(claims.P1191);
  const premiereDate = premiere ? time(premiere.mainsnak.datavalue) : null;
  if (premiereDate !== null) facts.push({ kind: "PREMIERE_DATE", date: premiereDate.date });

  for (const [property, kind] of [
    ["P4647", "PREMIERE_PLACE"],
    ["P826", "KEY"],
  ] as const) {
    const claim = best(claims[property]);
    const id = claim ? item(claim.mainsnak.datavalue) : null;
    if (id !== null) facts.push({ kind, item: labelled(id) });
  }

  const instruments = unique(
    usable(claims.P870).flatMap((claim) => item(claim.mainsnak.datavalue) ?? []),
  ).slice(0, MAX_ITEMS);
  if (instruments.length > 0) facts.push({ kind: "INSTRUMENTS", items: instruments.map(labelled) });

  const duration = durationOf(best(claims.P2047));
  if (duration !== null) facts.push({ kind: "DURATION", minutes: duration });

  const parts = usable(claims.P527)
    .map((claim, index) => ({
      id: item(claim.mainsnak.datavalue),
      order: ordinal(claim) ?? Number.MAX_SAFE_INTEGER,
      index,
    }))
    .filter((part): part is { id: string; order: number; index: number } => part.id !== null)
    .sort((a, b) => a.order - b.order || a.index - b.index)
    .slice(0, MAX_ITEMS);
  const movements = parts
    .map((part) => ({ title: labels.get(part.id) ?? {} }))
    .filter((part) => Object.keys(part.title).length > 0)
    .map((part, index) => ({ position: index + 1, title: part.title }));

  return { facts, movements };
}

/** Las afirmaciones que valen: sin las obsoletas y, si hay preferidas, solo esas. */
function usable(claims: RawClaim[] | undefined): RawClaim[] {
  const valid = (claims ?? []).filter((claim) => claim.rank !== "deprecated");
  const preferred = valid.filter((claim) => claim.rank === "preferred");
  return preferred.length > 0 ? preferred : valid;
}

function best(claims: RawClaim[] | undefined): RawClaim | undefined {
  return usable(claims)[0];
}

function item(datavalue: unknown): string | null {
  const parsed = ItemSchema.safeParse(datavalue);
  return parsed.success ? parsed.data.value.id : null;
}

/** Una fecha con la precisión que da Wikidata: año (9), mes (10) o día (11). */
function time(datavalue: unknown): { year: number; date: string } | null {
  const parsed = TimeSchema.safeParse(datavalue);
  if (!parsed.success) return null;
  const match = /^([+-])(\d{1,4})-(\d{2})-(\d{2})T/.exec(parsed.data.value.time);
  const precision = parsed.data.value.precision;
  if (match === null || precision < 9) return null;
  const year = Number(match[2]) * (match[1] === "-" ? -1 : 1);
  const yearText = `${match[1] === "-" ? "-" : ""}${match[2]!.padStart(4, "0")}`;
  if (precision === 9 || match[3] === "00") return { year, date: yearText };
  if (precision === 10 || match[4] === "00") return { year, date: `${yearText}-${match[3]}` };
  return { year, date: `${yearText}-${match[3]}-${match[4]}` };
}

/** El año de composición; con fecha temprana y tardía (o inicio y fin), el intervalo. */
function yearOf(claim: RawClaim | undefined): { from: number; to: number | null } | null {
  if (claim === undefined) return null;
  const qualifier = (...properties: string[]) => {
    for (const property of properties) {
      for (const snak of claim.qualifiers?.[property] ?? []) {
        const value = time(snak.datavalue);
        if (value !== null) return value.year;
      }
    }
    return null;
  };
  const main = time(claim.mainsnak.datavalue)?.year ?? null;
  const from = qualifier("P1319", "P580") ?? main;
  const to = qualifier("P1326", "P582");
  if (from === null) return to === null ? null : { from: to, to: null };
  return { from, to: to !== null && to > from ? to : null };
}

function durationOf(claim: RawClaim | undefined): number | null {
  if (claim === undefined) return null;
  const parsed = QuantitySchema.safeParse(claim.mainsnak.datavalue);
  if (!parsed.success) return null;
  const unit = /Q\d+$/.exec(parsed.data.value.unit)?.[0];
  const factor = unit === undefined ? undefined : MINUTES_PER_UNIT[unit];
  const amount = Number(parsed.data.value.amount);
  if (factor === undefined || !Number.isFinite(amount) || amount <= 0) return null;
  const minutes = Math.round(amount * factor * 10) / 10;
  return minutes > 0 && minutes <= 1000 ? minutes : null;
}

function ordinal(claim: RawClaim): number | null {
  const snak = claim.qualifiers?.P1545?.[0];
  const parsed = StringSchema.safeParse(snak?.datavalue);
  if (!parsed.success) return null;
  const value = Number(parsed.data.value);
  return Number.isFinite(value) ? value : null;
}

const unique = <T>(values: T[]) => [...new Set(values)];

export interface WikidataFactsClientOptions {
  /** `EXTERNAL_API_CONTACT`: lo pide Wikimedia en el User-Agent. */
  contact: string;
  fetch?: typeof fetch;
}

const WIKIDATA = "www.wikidata.org";

export class WikidataFactsClient implements WikidataFactsApi {
  readonly #http: PoliteHttp;

  constructor(options: WikidataFactsClientOptions) {
    this.#http = new PoliteHttp({
      userAgent: `app-musica-clasica-sheets/1.0 (${options.contact})`,
      allowedHosts: [WIKIDATA],
      minIntervalMs: 100,
      maxRetries: 2,
      timeoutMs: 10_000,
      maxWaitMs: 60_000,
      maxJsonBytes: 5 * 1024 * 1024,
      ...(options.fetch ? { fetch: options.fetch } : {}),
    });
  }

  async getClaims(id: string): Promise<Record<string, RawClaim[]> | null> {
    const body = await this.#entities([id], "claims");
    const entity = body.entities[id];
    if (entity === undefined || entity.missing !== undefined) return null;
    return entity.claims ?? {};
  }

  async getLabels(ids: readonly string[]): Promise<Map<string, Labels>> {
    const labels = new Map<string, Labels>();
    for (let start = 0; start < ids.length; start += MAX_IDS_PER_CALL) {
      const body = await this.#entities(ids.slice(start, start + MAX_IDS_PER_CALL), "labels");
      for (const entity of Object.values(body.entities)) {
        if (entity.missing !== undefined) continue;
        const found: Labels = {};
        for (const language of LABEL_LANGUAGES) {
          const value = entity.labels?.[language]?.value;
          if (value !== undefined) found[language] = value;
        }
        labels.set(entity.id, found);
      }
    }
    return labels;
  }

  async #entities(ids: readonly string[], props: "claims" | "labels") {
    const url = new URL(`https://${WIKIDATA}/w/api.php`);
    url.search = new URLSearchParams({
      action: "wbgetentities",
      ids: ids.join("|"),
      props,
      languages: LABEL_LANGUAGES.join("|"),
      format: "json",
      formatversion: "2",
    }).toString();
    const parsed = EntitiesSchema.safeParse(await this.#http.getJson(url));
    if (!parsed.success) throw new CatalogHttpError(`Respuesta inesperada de ${WIKIDATA}`);
    return parsed.data;
  }
}
