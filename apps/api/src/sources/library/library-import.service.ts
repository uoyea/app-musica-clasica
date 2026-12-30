import type { EmbeddingProvider } from "@music/ai";
import { Inject, Injectable } from "@nestjs/common";
import { EMBEDDING_PROVIDER } from "../../embeddings/embeddings.module.js";
import { PrismaService } from "../../prisma/prisma.service.js";
import { articleSections } from "../article-text.js";
import { type Chunk, chunkSections } from "../chunker.js";
import type { LibraryProblem, PreparedPart } from "./library-index.js";

/** El índice no se puede cargar: nada se guarda. */
export class LibraryRejectedError extends Error {
  constructor(readonly problems: LibraryProblem[]) {
    super("El índice del manual y los libros tiene problemas");
    this.name = "LibraryRejectedError";
  }
}

export interface LibraryImportResult {
  /** Partes guardadas, nuevas o en una versión nueva. */
  loaded: number;
  /** Partes que ya estaban con la misma huella. */
  unchanged: number;
}

type Owner = { workId: string } | { composerId: string };

interface PreparedDocument {
  part: PreparedPart;
  owner: Owner;
  chunks: Chunk[];
  embeddings: number[][];
}

const vector = (values: readonly number[]) => `[${values.join(",")}]`;
const at = ({ title, file, part }: PreparedPart) => `${title.id}/${file.id}/${part.id}`;

/**
 * Carga las partes del manual y los libros ya comprobadas (specs/rag-parte-2.md, «Importación»):
 * cada una es un documento con sus fragmentos y embeddings. No sale a internet.
 */
@Injectable()
export class LibraryImportService {
  constructor(
    private readonly prisma: PrismaService,
    @Inject(EMBEDDING_PROVIDER) private readonly embeddings: EmbeddingProvider,
  ) {}

  async importParts(parts: readonly PreparedPart[]): Promise<LibraryImportResult> {
    const owners = await this.#owners(parts);

    // Todo el cálculo antes de abrir la transacción: si algo falla, no se guarda nada.
    const pending: PreparedDocument[] = [];
    let unchanged = 0;
    for (const part of parts) {
      const existing = await this.prisma.sourceDocument.count({
        where: {
          type: part.title.type,
          language: part.title.language,
          title: part.documentTitle,
          revisionId: part.part.sha256!,
        },
      });
      if (existing > 0) {
        unchanged++;
        continue;
      }
      const sections = articleSections(part.text).map((section) => ({
        ...section,
        section: section.section === "" ? part.part.title : section.section,
      }));
      const chunks = await chunkSections(sections, this.embeddings);
      const embeddings =
        chunks.length > 0 ? await this.embeddings.embedPassages(chunks.map((c) => c.text)) : [];
      pending.push({ part, owner: owners.get(part)!, chunks, embeddings });
    }

    const model = this.embeddings.model;
    const workIds = [...owners.values()].flatMap((owner) =>
      "workId" in owner ? [owner.workId] : [],
    );
    await this.prisma.$transaction(async (tx) => {
      for (const { part, owner, chunks, embeddings } of pending) {
        const { title } = part;
        const workId = "workId" in owner ? owner.workId : null;
        const composerId = "composerId" in owner ? owner.composerId : null;
        const rows = await tx.$queryRaw<{ id: string }[]>`
          INSERT INTO source_documents (type, language, title, author, year, url, revision_id, license, work_id, composer_id)
          VALUES (${title.type}::"SourceType", ${title.language}, ${part.documentTitle}, ${part.author},
                  ${title.editionYear}, ${part.file.url}, ${part.part.sha256!}, ${title.license},
                  ${workId}::uuid, ${composerId}::uuid)
          RETURNING id`;
        if (chunks.length === 0) continue;
        await tx.$executeRaw`
          INSERT INTO source_fragments (document_id, section, position, text, embedding, embedding_model)
          SELECT ${rows[0]!.id}::uuid, s, p, t, e::vector, ${model}
          FROM unnest(${chunks.map((c) => c.section)}::text[], ${chunks.map((c) => c.position)}::int[],
                      ${chunks.map((c) => c.text)}::text[], ${embeddings.map(vector)}::text[]) AS x(s, p, t, e)`;
      }
      // Con textos propios, la obra cuenta como «con artículo propio». Cuándo se buscó en
      // Wikipedia no cambia: se sigue buscando igual (specs/rag-parte-2.md).
      if (workIds.length > 0) {
        await tx.work.updateMany({
          where: { id: { in: workIds } },
          data: { sourcesStatus: "OWN_ARTICLE" },
        });
      }
    });
    return { loaded: pending.length, unchanged };
  }

  /** La obra o el compositor de cada parte. Si alguno no está en el catálogo, no se carga nada. */
  async #owners(parts: readonly PreparedPart[]): Promise<Map<PreparedPart, Owner>> {
    const openOpusIds: string[] = [];
    const workWikidataIds: string[] = [];
    const composerWikidataIds: string[] = [];
    for (const { part } of parts) {
      const assigned = part.assignedTo!;
      if ("composer" in assigned) composerWikidataIds.push(assigned.composer.wikidataId);
      else if ("openOpusId" in assigned.work) openOpusIds.push(assigned.work.openOpusId);
      else workWikidataIds.push(assigned.work.wikidataId);
    }
    const [byOpenOpus, byWikidata, composers] = await Promise.all([
      this.prisma.work.findMany({
        where: { openOpusId: { in: openOpusIds } },
        select: { id: true, openOpusId: true },
      }),
      this.prisma.work.findMany({
        where: { wikidataId: { in: workWikidataIds } },
        select: { id: true, wikidataId: true },
      }),
      this.prisma.composer.findMany({
        where: { wikidataId: { in: composerWikidataIds } },
        select: { id: true, wikidataId: true },
      }),
    ]);
    const workByOpenOpus = new Map(byOpenOpus.map((w) => [w.openOpusId, w.id]));
    const workByWikidata = new Map(byWikidata.map((w) => [w.wikidataId, w.id]));
    const composerByWikidata = new Map(composers.map((c) => [c.wikidataId, c.id]));

    const owners = new Map<PreparedPart, Owner>();
    const problems: LibraryProblem[] = [];
    for (const prepared of parts) {
      const assigned = prepared.part.assignedTo!;
      if ("composer" in assigned) {
        const id = composerByWikidata.get(assigned.composer.wikidataId);
        if (id === undefined) {
          problems.push({
            code: "UNKNOWN_COMPOSER",
            at: at(prepared),
            detail: assigned.composer.wikidataId,
          });
        } else owners.set(prepared, { composerId: id });
        continue;
      }
      const key =
        "openOpusId" in assigned.work ? assigned.work.openOpusId : assigned.work.wikidataId;
      const id = "openOpusId" in assigned.work ? workByOpenOpus.get(key) : workByWikidata.get(key);
      if (id === undefined) problems.push({ code: "UNKNOWN_WORK", at: at(prepared), detail: key });
      else owners.set(prepared, { workId: id });
    }
    if (problems.length > 0) throw new LibraryRejectedError(problems);
    return owners;
  }
}
