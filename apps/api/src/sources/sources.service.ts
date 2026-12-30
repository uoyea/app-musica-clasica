import { type EmbeddingProvider, EmbeddingUnavailableError } from "@music/ai";
import { HttpStatus, Inject, Injectable, Logger } from "@nestjs/common";
import { AppException } from "../common/app-exception.js";
import { CatalogHttpError } from "../catalog/polite-http.js";
import { candidatesFor } from "../catalog/work-linking.js";
import { EMBEDDING_PROVIDER } from "../embeddings/embeddings.module.js";
import { PrismaService } from "../prisma/prisma.service.js";
import { articleSections } from "./article-text.js";
import { type Chunk, chunkSections } from "./chunker.js";
import {
  CANDIDATES,
  type FragmentOwner,
  type SourceKind,
  selectFragments,
} from "./fragment-selection.js";
import {
  WIKIPEDIA_LANGUAGES,
  WIKIPEDIA_LICENSE,
  type WikidataEntity,
  type WikimediaApi,
  type WikipediaArticle,
} from "./wikimedia-client.js";

export const WIKIMEDIA_API = Symbol("WIKIMEDIA_API");

/** Una obra sin artículo propio se vuelve a buscar pasado este tiempo (specs/rag.md). */
const RECHECK_MS = 90 * 24 * 60 * 60 * 1000;

/** Cuántos fragmentos llegan a cada destino (specs/rag.md, «Búsqueda de fragmentos»). */
const LIMITS = { LOCAL: 12, EXTERNAL: 8 } as const;

export type SourcesStatus = "OWN_ARTICLE" | "NO_ARTICLE";

/** Wikipedia, Wikidata o el modelo no responden: lo que necesita fuentes queda «no disponible». */
export class SourcesUnavailableError extends Error {
  constructor(cause: unknown) {
    super("Las fuentes no están disponibles", { cause });
    this.name = "SourcesUnavailableError";
  }
}

export interface FoundFragment {
  id: string;
  text: string;
  section: string;
  type: SourceKind;
  owner: FragmentOwner;
  source: {
    title: string;
    language: string;
    url: string;
    revisionId: string;
    license: string;
    author: string | null;
    year: number | null;
  };
}

/** Un artículo aceptado, ya troceado y con sus embeddings, listo para guardar. */
interface PreparedArticle {
  article: WikipediaArticle;
  owner: { workId: string } | { composerId: string };
  chunks: Chunk[];
  embeddings: number[][];
}

interface WorkToSource {
  id: string;
  title: string;
  wikidataId: string | null;
  sourcesStatus: "PENDING" | SourcesStatus;
  sourcesCheckedAt: Date | null;
  composer: { id: string; name: string; wikidataId: string | null };
}

const vector = (values: readonly number[]) => `[${values.join(",")}]`;

/**
 * Las fuentes de cada obra (specs/rag.md): los artículos de Wikipedia de la obra y de su
 * compositor, partidos en fragmentos con su embedding, y la búsqueda de los más cercanos a un tema.
 */
@Injectable()
export class SourcesService {
  readonly #logger = new Logger(SourcesService.name);
  /** Peticiones en curso por obra: dos a la vez esperan a la misma (specs/rag.md, «Concurrencia»). */
  readonly #pending = new Map<string, Promise<SourcesStatus>>();

  constructor(
    private readonly prisma: PrismaService,
    @Inject(WIKIMEDIA_API) private readonly wiki: WikimediaApi,
    @Inject(EMBEDDING_PROVIDER) private readonly embeddings: EmbeddingProvider,
  ) {}

  /**
   * Se asegura de que la obra tenga sus fuentes. Con refresh (un Admin regenera), vuelve a pedir los
   * artículos y guarda las versiones nuevas sin borrar las anteriores.
   */
  ensureSources(workId: string, options: { refresh?: boolean } = {}): Promise<SourcesStatus> {
    const running = this.#pending.get(workId);
    if (running !== undefined) return running;
    const promise = this.#ensure(workId, options.refresh ?? false).finally(() =>
      this.#pending.delete(workId),
    );
    this.#pending.set(workId, promise);
    return promise;
  }

  async #ensure(workId: string, refresh: boolean): Promise<SourcesStatus> {
    const work = await this.prisma.work.findUnique({
      where: { id: workId },
      select: {
        id: true,
        title: true,
        wikidataId: true,
        sourcesStatus: true,
        sourcesCheckedAt: true,
        composer: { select: { id: true, name: true, wikidataId: true } },
      },
    });
    if (work === null) throw new AppException("WORK_NOT_FOUND", HttpStatus.NOT_FOUND);

    if (!refresh) {
      const recent =
        work.sourcesCheckedAt !== null && Date.now() - work.sourcesCheckedAt.getTime() < RECHECK_MS;
      if (work.sourcesStatus === "NO_ARTICLE" && recent) return "NO_ARTICLE";
      if (work.sourcesStatus === "OWN_ARTICLE") {
        // Con textos propios del manual o de un libro, Wikipedia se sigue buscando como en una
        // obra sin artículo: si nunca se buscó o si han pasado 90 días (specs/rag-parte-2.md).
        const hasArticle = (await this.#wikipediaCount({ workId: work.id })) > 0;
        if (hasArticle || recent) return "OWN_ARTICLE";
      }
    }

    let prepared: { linkTo: string | null; articles: PreparedArticle[] };
    try {
      prepared = await this.#prepare(work, refresh);
    } catch (error) {
      if (error instanceof CatalogHttpError || error instanceof EmbeddingUnavailableError) {
        this.#logger.warn(`Fuentes no disponibles: ${error.message}`);
        throw new SourcesUnavailableError(error);
      }
      throw error;
    }
    return this.#save(work.id, prepared);
  }

  #wikipediaCount(owner: { workId: string } | { composerId: string }) {
    return this.prisma.sourceDocument.count({ where: { ...owner, type: "WIKIPEDIA" } });
  }

  /** Todo lo que viene de fuera, antes de tocar la base de datos: si algo falla, no se guarda nada. */
  async #prepare(work: WorkToSource, refresh: boolean) {
    const linkTo = work.wikidataId === null ? await this.#findEntity(work) : null;
    const entityId = work.wikidataId ?? linkTo;
    const composerEntityId = work.composer.wikidataId;

    // Los textos del manual o de los libros no cuentan: el artículo de Wikipedia se busca igual.
    const composerHasTexts = (await this.#wikipediaCount({ composerId: work.composer.id })) > 0;
    const wantComposer = composerEntityId !== null && (refresh || !composerHasTexts);

    const ids = [entityId, wantComposer ? composerEntityId : null].filter((id) => id !== null);
    const entities =
      ids.length > 0 ? await this.wiki.getEntities(ids) : new Map<string, WikidataEntity>();

    const articles: PreparedArticle[] = [];
    if (entityId !== null) {
      for (const article of await this.#articlesOf(entities.get(entityId), entityId)) {
        articles.push(await this.#chunkAndEmbed(article, { workId: work.id }));
      }
    }
    if (wantComposer) {
      for (const article of await this.#articlesOf(
        entities.get(composerEntityId),
        composerEntityId,
      )) {
        articles.push(await this.#chunkAndEmbed(article, { composerId: work.composer.id }));
      }
    }
    return { linkTo, articles };
  }

  /**
   * Una obra sin enlazar: se busca en la Wikipedia en inglés por título y compositor, y solo se
   * enlaza con las mismas reglas que la precarga (specs/precarga-catalogo.md): mismo compositor,
   * mismo número de catálogo o mismo título completo en inglés, una sola candidata y que no sea ya
   * de otra obra.
   */
  async #findEntity(work: WorkToSource): Promise<string | null> {
    if (work.composer.wikidataId === null) return null;
    const results = await this.wiki.searchArticles(`${work.title} ${work.composer.name}`);
    const ids = results.flatMap((result) =>
      !result.disambiguation && result.wikibaseItem !== null ? [result.wikibaseItem] : [],
    );
    if (ids.length === 0) return null;

    const entities = await this.wiki.getEntities(ids);
    const sameComposer = [...entities.values()].filter((entity) =>
      entity.composers.includes(work.composer.wikidataId!),
    );
    const candidates = candidatesFor(
      { openOpusId: work.id, title: work.title },
      sameComposer.map((entity) => ({
        wikidataId: entity.id,
        labelEn: entity.labelEn,
        codes: entity.codes,
      })),
    );
    if (candidates.length !== 1) return null;

    const taken = await this.prisma.work.count({ where: { wikidataId: candidates[0]! } });
    return taken === 0 ? candidates[0]! : null;
  }

  /**
   * Los artículos de una entidad en los cuatro idiomas. Se descartan las desambiguaciones y los
   * que, por una redirección, son de otra entidad.
   */
  async #articlesOf(
    entity: WikidataEntity | undefined,
    entityId: string,
  ): Promise<WikipediaArticle[]> {
    if (entity === undefined) return [];
    const found: WikipediaArticle[] = [];
    for (const language of WIKIPEDIA_LANGUAGES) {
      const title = entity.sitelinks[language];
      if (title === undefined) continue;
      const article = await this.wiki.getArticle(language, title);
      if (article === null || article.disambiguation || article.wikibaseItem !== entityId) continue;
      found.push(article);
    }
    return found;
  }

  async #chunkAndEmbed(
    article: WikipediaArticle,
    owner: PreparedArticle["owner"],
  ): Promise<PreparedArticle> {
    const chunks = await chunkSections(articleSections(article.text), this.embeddings);
    const embeddings =
      chunks.length > 0 ? await this.embeddings.embedPassages(chunks.map((c) => c.text)) : [];
    return { article, owner, chunks, embeddings };
  }

  /** Se guarda todo o nada. Una versión que ya está no se repite: solo se marca como la última leída. */
  async #save(workId: string, prepared: { linkTo: string | null; articles: PreparedArticle[] }) {
    const model = this.embeddings.model;
    return this.prisma.$transaction(async (tx) => {
      for (const { article, owner, chunks, embeddings } of prepared.articles) {
        const workOwner = "workId" in owner ? owner.workId : null;
        const composerOwner = "composerId" in owner ? owner.composerId : null;
        const rows = await tx.$queryRaw<{ id: string; inserted: boolean }[]>`
          INSERT INTO source_documents (type, language, title, url, revision_id, license, work_id, composer_id)
          VALUES ('WIKIPEDIA', ${article.language}, ${article.title}, ${article.url}, ${article.revisionId},
                  ${WIKIPEDIA_LICENSE}, ${workOwner}::uuid, ${composerOwner}::uuid)
          ON CONFLICT (type, language, title, revision_id) DO UPDATE SET fetched_at = now()
          RETURNING id, (xmax = 0) AS inserted`;
        const document = rows[0]!;
        if (!document.inserted || chunks.length === 0) continue;
        await tx.$executeRaw`
          INSERT INTO source_fragments (document_id, section, position, text, embedding, embedding_model)
          SELECT ${document.id}::uuid, s, p, t, e::vector, ${model}
          FROM unnest(${chunks.map((c) => c.section)}::text[], ${chunks.map((c) => c.position)}::int[],
                      ${chunks.map((c) => c.text)}::text[], ${embeddings.map(vector)}::text[]) AS x(s, p, t, e)`;
      }

      const ownTexts = await tx.sourceDocument.count({ where: { workId } });
      const status: SourcesStatus = ownTexts > 0 ? "OWN_ARTICLE" : "NO_ARTICLE";
      await tx.work.update({
        where: { id: workId },
        data: {
          sourcesStatus: status,
          sourcesCheckedAt: new Date(),
          ...(prepared.linkTo !== null ? { wikidataId: prepared.linkTo } : {}),
        },
      });
      return status;
    });
  }

  /**
   * Los fragmentos más cercanos a un tema, solo de la obra y de su compositor, de la última versión
   * de cada documento y calculados con el mismo modelo.
   */
  async findFragments(
    workId: string,
    topic: string,
    options: { target: keyof typeof LIMITS },
  ): Promise<FoundFragment[]> {
    const work = await this.prisma.work.findUnique({
      where: { id: workId },
      select: { composerId: true },
    });
    if (work === null) throw new AppException("WORK_NOT_FOUND", HttpStatus.NOT_FOUND);

    let query: number[];
    try {
      query = await this.embeddings.embedQuery(topic);
    } catch (error) {
      if (error instanceof EmbeddingUnavailableError) throw new SourcesUnavailableError(error);
      throw error;
    }

    const rows = await this.prisma.$queryRaw<
      {
        id: string;
        text: string;
        section: string;
        type: SourceKind;
        owner: FragmentOwner;
        title: string;
        language: string;
        url: string;
        revision_id: string;
        license: string;
        author: string | null;
        year: number | null;
      }[]
    >`
      WITH current_documents AS (
        SELECT DISTINCT ON (work_id, composer_id, type, language, CASE WHEN type = 'WIKIPEDIA' THEN '' ELSE title END) *
        FROM source_documents
        WHERE work_id = ${workId}::uuid OR composer_id = ${work.composerId}::uuid
        ORDER BY work_id, composer_id, type, language, CASE WHEN type = 'WIKIPEDIA' THEN '' ELSE title END,
                 fetched_at DESC
      )
      SELECT f.id, f.text, f.section, d.type::text AS type,
             CASE WHEN d.work_id IS NULL THEN 'COMPOSER' ELSE 'WORK' END AS owner,
             d.title, d.language, d.url, d.revision_id, d.license, d.author, d.year
      FROM source_fragments f
      JOIN current_documents d ON d.id = f.document_id
      WHERE f.embedding_model = ${this.embeddings.model}
      ORDER BY f.embedding <=> ${vector(query)}::vector, f.id
      LIMIT ${CANDIDATES}`;

    const chosen = selectFragments(rows, {
      limit: LIMITS[options.target],
      workHasOwnTexts: rows.some((row) => row.owner === "WORK"),
    });
    return chosen.map((row) => ({
      id: row.id,
      text: row.text,
      section: row.section,
      type: row.type,
      owner: row.owner,
      source: {
        title: row.title,
        language: row.language,
        url: row.url,
        revisionId: row.revision_id,
        license: row.license,
        author: row.author,
        year: row.year,
      },
    }));
  }
}
