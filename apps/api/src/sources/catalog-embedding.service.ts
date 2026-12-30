import { createHash } from "node:crypto";
import type { EmbeddingProvider } from "@music/ai";
import { Inject, Injectable } from "@nestjs/common";
import { EMBEDDING_PROVIDER } from "../embeddings/embeddings.module.js";
import { PrismaService } from "../prisma/prisma.service.js";

export interface WorkEmbeddingFields {
  title: string;
  subtitle: string | null;
  titleEs: string;
  titleCa: string;
  genre: string | null;
  composer: { name: string; epoch: string | null };
}

/** Lo que representa a una obra en la búsqueda por parecido (specs/rag.md, «Embeddings»). */
export function workEmbeddingText(work: WorkEmbeddingFields): string {
  return [
    work.titleEs,
    work.titleCa,
    work.title,
    work.subtitle,
    work.composer.name,
    work.genre,
    work.composer.epoch,
  ]
    .filter((part): part is string => part !== null && part.trim() !== "")
    .join(" | ");
}

const sha256 = (text: string) => createHash("sha256").update(text).digest("hex");

/** Cuántas obras se leen de cada vez para ver cuáles faltan. */
const PAGE = 1000;

/**
 * pnpm catalog:embed: el embedding de cada obra del catálogo. Solo calcula las que faltan, las que
 * han cambiado de texto y las hechas con otro modelo; cada tanda se guarda al terminarla, así que
 * un corte a mitad no pierde lo hecho.
 */
@Injectable()
export class CatalogEmbeddingService {
  constructor(
    private readonly prisma: PrismaService,
    @Inject(EMBEDDING_PROVIDER) private readonly embeddings: EmbeddingProvider,
  ) {}

  async embedPending(options: { batchSize?: number } = {}): Promise<{ embedded: number }> {
    const batchSize = options.batchSize ?? 32;
    const model = this.embeddings.model;
    let embedded = 0;
    let cursor: string | undefined;

    for (;;) {
      const works = await this.prisma.work.findMany({
        take: PAGE,
        ...(cursor !== undefined ? { skip: 1, cursor: { id: cursor } } : {}),
        orderBy: { id: "asc" },
        select: {
          id: true,
          title: true,
          subtitle: true,
          titleEs: true,
          titleCa: true,
          genre: true,
          embeddingModel: true,
          embeddingTextHash: true,
          composer: { select: { name: true, epoch: true } },
        },
      });
      if (works.length === 0) break;
      cursor = works.at(-1)!.id;

      const pending = works.flatMap((work) => {
        const text = workEmbeddingText(work);
        const hash = sha256(text);
        return work.embeddingModel === model && work.embeddingTextHash === hash
          ? []
          : [{ id: work.id, text, hash }];
      });

      for (let i = 0; i < pending.length; i += batchSize) {
        const batch = pending.slice(i, i + batchSize);
        const vectors = await this.embeddings.embedPassages(batch.map((work) => work.text));
        await this.prisma.$executeRaw`
          UPDATE works AS w
          SET embedding = x.e::vector, embedding_model = ${model}, embedding_text_hash = x.h
          FROM unnest(${batch.map((work) => work.id)}::uuid[], ${vectors.map((v) => `[${v.join(",")}]`)}::text[],
                      ${batch.map((work) => work.hash)}::text[]) AS x(id, e, h)
          WHERE w.id = x.id`;
        embedded += batch.length;
      }
    }
    return { embedded };
  }
}
