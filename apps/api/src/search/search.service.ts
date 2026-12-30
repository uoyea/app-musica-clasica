import { Injectable } from "@nestjs/common";
import {
  type ComposerSummary,
  type Facet,
  type Locale,
  SEARCH_LIMITS,
  type SearchQuery,
  type SearchResult,
  type WorkSummary,
  composerSlug,
  workSlug,
} from "@music/schemas";
import { Prisma } from "../generated/prisma/client.js";
import { recognizeFacets } from "../facets/facet-words.js";
import { PrismaService } from "../prisma/prisma.service.js";
import { worksWithSheet } from "../sheets/sheet-status.js";
import { type ParsedQuery, onlyStopWords, parseQuery } from "./search-text.js";

/**
 * Búsqueda en el catálogo (F-02, parte 1). No usa la IA. El orden: número de catálogo exacto,
 * todas las palabras en el título o el compositor, y palabras parecidas (erratas). A igualdad,
 * primero las destacadas. El texto buscado nunca se registra.
 *
 * Las facetas (specs/facetas.md) son filtros que se cumplen siempre: las que se eligen a mano y
 * las que se reconocen en el texto, que ya no cuentan como texto.
 */

/** Las palabras más cortas no se comparan por parecido: «op» y «la» se parecen a demasiadas. */
const MIN_FUZZY_LENGTH = 4;
/** Lo parecida que tiene que ser una palabra para contar como errata (de 0 a 1). */
const FUZZY_THRESHOLD = 0.5;

interface RankedId {
  id: string;
}

/** La condición de una faceta sobre la obra `w`. */
function facetCondition(facet: Facet): Prisma.Sql {
  switch (facet.kind) {
    case "scoring":
      return Prisma.sql`EXISTS (SELECT 1 FROM work_facets f
        WHERE f.work_id = w.id AND f.kind = 'SCORING' AND f.value = ${facet.value})`;
    case "form":
      return Prisma.sql`EXISTS (SELECT 1 FROM work_facets f
        WHERE f.work_id = w.id AND f.kind = 'FORM' AND f.value = ${facet.value})`;
    case "epoch":
      return Prisma.sql`EXISTS (SELECT 1 FROM composers x
        WHERE x.id = w.composer_id AND x.epoch = ${facet.value}::"Epoch")`;
    case "genre":
      return Prisma.sql`w.genre = ${facet.value}::"Genre"`;
  }
}

const allOf = (facets: readonly Facet[]): Prisma.Sql =>
  facets.length === 0 ? Prisma.sql`TRUE` : Prisma.join(facets.map(facetCondition), " AND ");

const sameFacet = (a: Facet, b: Facet) => a.kind === b.kind && a.value === b.value;

/** Los filtros elegidos a mano, como facetas. */
function chosenFacets(query: SearchQuery): Facet[] {
  return [
    ...query.scoring.map((value) => ({ kind: "scoring", value }) as const),
    ...(query.form === undefined ? [] : [{ kind: "form", value: query.form } as const]),
    ...(query.epoch === undefined ? [] : [{ kind: "epoch", value: query.epoch } as const]),
    ...(query.genre === undefined ? [] : [{ kind: "genre", value: query.genre } as const]),
  ];
}

const wordPattern = (word: string) => Prisma.sql`('\\m' || ${word} || '\\M')`;

/** Cuánto encaja una palabra en un nombre: 1 si está entera; si no, su parecido. */
function wordScore(word: string): Prisma.Sql {
  return word.length >= MIN_FUZZY_LENGTH && !/^\d+$/.test(word)
    ? Prisma.sql`CASE WHEN s.normalized_name ~ ${wordPattern(word)} THEN 1.0
        ELSE word_similarity(${word}, s.normalized_name) END`
    : Prisma.sql`CASE WHEN s.normalized_name ~ ${wordPattern(word)} THEN 1.0 ELSE 0 END`;
}

function wordMatches(word: string): Prisma.Sql {
  return word.length >= MIN_FUZZY_LENGTH && !/^\d+$/.test(word)
    ? Prisma.sql`(s.normalized_name ~ ${wordPattern(word)}
        OR word_similarity(${word}, s.normalized_name) >= ${FUZZY_THRESHOLD})`
    : Prisma.sql`s.normalized_name ~ ${wordPattern(word)}`;
}

/** Las obras en las que está una palabra: en sus títulos o en el nombre de su compositor. */
function worksWithWord(word: string, index: number): Prisma.Sql {
  const name = Prisma.raw(`w${index}`);
  return Prisma.sql`${name} AS (
    SELECT id, max(score) AS score FROM (
      SELECT s.work_id AS id, ${wordScore(word)} AS score
      FROM search_names s
      WHERE s.work_id IS NOT NULL AND ${wordMatches(word)}
      UNION ALL
      SELECT w.id, ${wordScore(word)} AS score
      FROM search_names s JOIN works w ON w.composer_id = s.composer_id
      WHERE s.composer_id IS NOT NULL AND ${wordMatches(word)}
    ) AS hits GROUP BY id
  )`;
}

@Injectable()
export class SearchService {
  constructor(private readonly prisma: PrismaService) {}

  async search(query: SearchQuery): Promise<SearchResult> {
    const recognized = recognizeFacets(query.q, query.asText);
    const chosen = chosenFacets(query);
    const filters = [...recognized.facets];
    for (const facet of chosen)
      if (!filters.some((known) => sameFacet(known, facet))) filters.push(facet);
    // Con facetas, lo que queda puede ser solo relleno («para y del»): entonces no se busca texto.
    const text =
      recognized.facets.length > 0 && onlyStopWords(recognized.text) ? "" : recognized.text;
    const parsed = parseQuery(text);
    const size = SEARCH_LIMITS.pageSize;
    const wantWorks = query.type !== "composers";
    const wantComposers = query.type !== "works";
    const [workIds, composerIds] = await Promise.all([
      wantWorks ? this.#workIds(parsed, filters, query.offset, size + 1) : [],
      wantComposers ? this.#composerIds(parsed, query.offset, size + 1) : [],
    ]);
    const [works, composers, blockedBy] = await Promise.all([
      this.#workSummaries(workIds.slice(0, size), query.locale),
      this.#composerSummaries(composerIds.slice(0, size), query.locale),
      wantWorks && workIds.length === 0 && query.offset === 0
        ? this.#blockingFacet(parsed, filters)
        : null,
    ]);
    return {
      works: { items: works, hasMore: workIds.length > size },
      composers: { items: composers, hasMore: composerIds.length > size },
      recognized: recognized.facets,
      blockedBy,
    };
  }

  /** Sin obras: el primer filtro que, quitado, daría alguna (specs/facetas.md). */
  async #blockingFacet(parsed: ParsedQuery, filters: readonly Facet[]): Promise<Facet | null> {
    for (const facet of filters) {
      const others = filters.filter((other) => other !== facet);
      if ((await this.#workIds(parsed, others, 0, 1)).length > 0) return facet;
    }
    return null;
  }

  async #workIds(
    parsed: ParsedQuery,
    filters: readonly Facet[],
    offset: number,
    limit: number,
  ): Promise<string[]> {
    const words = parsed.required;
    if (words.length === 0 && parsed.catalogNumbers.length === 0) {
      if (filters.length === 0) return [];
      // Solo filtros: todas las obras que los cumplen, primero las destacadas.
      const rows = await this.prisma.$queryRaw<RankedId[]>`
        SELECT w.id FROM works w WHERE ${allOf(filters)}
        ORDER BY w.is_featured DESC, w.title, w.id
        OFFSET ${offset} LIMIT ${limit}`;
      return rows.map((row) => row.id);
    }
    const ctes = words.map(worksWithWord);
    const joined =
      words.length === 0
        ? null
        : Prisma.sql`SELECT w0.id, ${Prisma.join(
            words.map((_, i) => Prisma.raw(`w${i}.score`)),
            " + ",
          )} AS score, ${Prisma.join(
            words.map((_, i) => Prisma.raw(`w${i}.score = 1.0`)),
            " AND ",
          )} AS exact
          FROM w0 ${Prisma.raw(
            words
              .slice(1)
              .map((_, i) => `JOIN w${i + 1} USING (id)`)
              .join(" "),
          )}`;
    // Con «op. 27 no. 2», la que tiene «op 27/2» va antes que las que solo tienen «op 27».
    const codes = Prisma.sql`SELECT s.work_id AS id, count(DISTINCT s.normalized_name) AS hits
      FROM search_names s
      WHERE s.source = 'CATALOG' AND s.work_id IS NOT NULL
        AND s.normalized_name = ANY(${parsed.catalogNumbers}::text[])
      GROUP BY s.work_id`;
    // Con «sinfonia 9», la que tiene «sinfonia 9» seguido va antes que «sinfonia 1, op. 9».
    const phrase = words.join(" ");
    const inOrder = Prisma.sql`EXISTS (SELECT 1 FROM search_names p
      WHERE p.work_id = matched.id AND p.normalized_name ~ ${wordPattern(phrase)})`;
    const optional =
      parsed.optional.length === 0
        ? Prisma.empty
        : Prisma.sql`(SELECT count(DISTINCT o.word) FROM search_names s,
            unnest(${parsed.optional}::text[]) AS o(word)
            WHERE s.work_id = c.id AND s.normalized_name ~ ('\\m' || o.word || '\\M')) DESC,`;

    const rows = await this.prisma.$queryRaw<RankedId[]>`
      WITH ${Prisma.join([...ctes, Prisma.sql`code_hits AS (${codes})`], ", ")},
      matched AS (
        ${joined ?? Prisma.sql`SELECT NULL::uuid AS id, 0::float AS score, false AS exact WHERE false`}
      )
      SELECT c.id FROM (
        SELECT id, min(tier) AS tier, max(score) AS score FROM (
          SELECT id, CASE WHEN NOT exact THEN 3 WHEN ${inOrder} THEN 1 ELSE 2 END AS tier, score
          FROM matched
          UNION ALL
          SELECT id, -hits AS tier, ${words.length}::float AS score FROM code_hits
        ) AS t GROUP BY id
      ) AS c
      JOIN works w ON w.id = c.id
      WHERE ${allOf(filters)}
      ORDER BY c.tier, w.is_featured DESC, c.score DESC, ${optional}
        similarity(${parsed.normalized}, lower(unaccent(w.title))) DESC, w.title, w.id
      OFFSET ${offset} LIMIT ${limit}`;
    return rows.map((row) => row.id);
  }

  /** Un compositor sale si alguna de las palabras está, o se parece, en uno de sus nombres. */
  async #composerIds(parsed: ParsedQuery, offset: number, limit: number): Promise<string[]> {
    const words = parsed.required.filter((word) => !/^\d+$/.test(word));
    if (words.length === 0) return [];
    const scores = words.map(
      (word) => Prisma.sql`max(${wordScore(word)}) FILTER (WHERE ${wordMatches(word)})`,
    );
    const rows = await this.prisma.$queryRaw<RankedId[]>`
      SELECT c.id FROM (
        SELECT s.composer_id AS id,
          ${Prisma.join(
            scores.map((score) => Prisma.sql`coalesce(${score}, 0)`),
            " + ",
          )} AS score,
          ${Prisma.join(
            scores.map((score) => Prisma.sql`(${score} IS NOT NULL)::int`),
            " + ",
          )} AS found
        FROM search_names s
        WHERE s.composer_id IS NOT NULL
          AND (${Prisma.join(words.map(wordMatches), " OR ")})
        GROUP BY s.composer_id
      ) AS c
      JOIN composers x ON x.id = c.id
      ORDER BY c.found DESC, c.score DESC, x.name, x.id
      OFFSET ${offset} LIMIT ${limit}`;
    return rows.map((row) => row.id);
  }

  async #workSummaries(ids: string[], locale: Locale): Promise<WorkSummary[]> {
    if (ids.length === 0) return [];
    const rows = await this.prisma.work.findMany({
      where: { id: { in: ids } },
      include: { composer: true },
    });
    const byId = new Map(rows.map((row) => [row.id, row]));
    const withSheet = await worksWithSheet(this.prisma, ids);
    return ids.map((id) => toWorkSummary(byId.get(id)!, locale, withSheet.has(id)));
  }

  async #composerSummaries(ids: string[], locale: Locale): Promise<ComposerSummary[]> {
    if (ids.length === 0) return [];
    const rows = await this.prisma.composer.findMany({ where: { id: { in: ids } } });
    const byId = new Map(rows.map((row) => [row.id, row]));
    return ids.map((id) => toComposerSummary(byId.get(id)!, locale));
  }
}

type ComposerRow = Prisma.ComposerGetPayload<object>;
type WorkRow = Prisma.WorkGetPayload<{ include: { composer: true } }>;

export const composerName = (composer: ComposerRow, locale: Locale): string =>
  locale === "es" ? composer.nameEs : composer.nameCa;
export const workTitle = (work: Omit<WorkRow, "composer">, locale: Locale): string =>
  locale === "es" ? work.titleEs : work.titleCa;

export function toWorkSummary(work: WorkRow, locale: Locale, hasSheet: boolean): WorkSummary {
  const title = workTitle(work, locale);
  const composer = composerName(work.composer, locale);
  return {
    code: work.shortCode,
    slug: workSlug(composer, title),
    title,
    originalTitle: work.title === title ? null : work.title,
    composer: {
      code: work.composer.shortCode,
      slug: composerSlug(composer),
      name: composer,
    },
    genre: work.genre,
    isFeatured: work.isFeatured,
    hasSheet,
  };
}

export function toComposerSummary(composer: ComposerRow, locale: Locale): ComposerSummary {
  const name = composerName(composer, locale);
  return {
    code: composer.shortCode,
    slug: composerSlug(name),
    name,
    birthYear: composer.birthYear,
    deathYear: composer.deathYear,
    portraitFile: composer.portraitFile,
  };
}
