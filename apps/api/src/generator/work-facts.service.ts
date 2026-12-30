import { Inject, Injectable, Logger } from "@nestjs/common";
import {
  type FactKind,
  LabelsSchema,
  type VerifiedFact,
  VerifiedFactValueSchema,
  type VerifiedMovement,
} from "@music/schemas";
import { CatalogHttpError } from "../catalog/polite-http.js";
import { PrismaService } from "../prisma/prisma.service.js";
import { SourcesUnavailableError } from "../sources/sources.service.js";
import { type WikidataFactsApi, fetchWorkFacts, wikidataUrl } from "./wikidata-facts.js";

export const WIKIDATA_FACTS_API = Symbol("WIKIDATA_FACTS_API");

export interface WorkFacts {
  facts: VerifiedFact[];
  movements: VerifiedMovement[];
  /** Los datos que ya tienen una fuente verificada: la IA no los sustituye. */
  verifiedKinds: Set<FactKind>;
}

/**
 * Los datos básicos de una obra (F-03). Se buscan en Wikidata una sola vez, cuando el generador
 * pide su contexto, y se guardan como verificados. Pedir la ficha no llama a ninguna fuente.
 */
@Injectable()
export class WorkFactsService {
  readonly #logger = new Logger(WorkFactsService.name);

  constructor(
    private readonly prisma: PrismaService,
    @Inject(WIKIDATA_FACTS_API) private readonly wikidata: WikidataFactsApi,
  ) {}

  /** Busca los datos si aún no se han buscado. Sin conexión, lanza `SourcesUnavailableError`. */
  async ensure(workId: string): Promise<void> {
    const work = await this.prisma.work.findUniqueOrThrow({
      where: { id: workId },
      select: { wikidataId: true, factsFetchedAt: true },
    });
    // Sin enlace a Wikidata no se marca como buscada: si se enlaza más tarde, se buscará entonces.
    if (work.factsFetchedAt !== null || work.wikidataId === null) return;

    let found: Awaited<ReturnType<typeof fetchWorkFacts>>;
    try {
      found = await fetchWorkFacts(this.wikidata, work.wikidataId);
    } catch (error) {
      if (error instanceof CatalogHttpError) {
        this.#logger.warn(`Wikidata no disponible: ${error.message}`);
        throw new SourcesUnavailableError(error);
      }
      throw error;
    }

    const sourceUrl = wikidataUrl(work.wikidataId);
    await this.prisma.$transaction(async (tx) => {
      // Wikidata va antes que lo que haya leído la IA en Wikipedia (F-03).
      const kinds = found.facts.map((fact) => fact.kind);
      await tx.workFact.deleteMany({
        where: { workId, kind: { in: kinds }, source: "WIKIPEDIA_AI" },
      });
      await tx.workFact.createMany({
        data: found.facts.map((value) => ({
          workId,
          kind: value.kind,
          value,
          source: "WIKIDATA" as const,
          sourceUrl,
        })),
        skipDuplicates: true,
      });
      const hasMovements = (await tx.movement.count({ where: { workId } })) > 0;
      if (!hasMovements) {
        await tx.movement.createMany({
          data: found.movements.map((movement) => ({
            workId,
            position: movement.position,
            title: movement.title,
            source: "WIKIDATA" as const,
            sourceUrl,
          })),
        });
      }
      await tx.work.update({ where: { id: workId }, data: { factsFetchedAt: new Date() } });
    });
  }

  /** Los datos verificados guardados. Lo que no cumple su esquema se ignora. */
  async verified(workId: string): Promise<WorkFacts> {
    const [facts, movements] = await Promise.all([
      this.prisma.workFact.findMany({
        where: { workId, source: { not: "WIKIPEDIA_AI" } },
        orderBy: { kind: "asc" },
      }),
      this.prisma.movement.findMany({
        where: { workId, source: { not: "WIKIPEDIA_AI" } },
        orderBy: { position: "asc" },
      }),
    ]);
    const verifiedFacts = facts.flatMap((fact) => {
      const value = VerifiedFactValueSchema.safeParse(fact.value);
      return value.success && value.data.kind === fact.kind
        ? [{ value: value.data, sourceUrl: fact.sourceUrl ?? "" }]
        : [];
    });
    return {
      facts: verifiedFacts,
      movements: movements.flatMap((movement) => {
        const title = LabelsSchema.safeParse(movement.title);
        return title.success
          ? [
              {
                position: movement.position,
                title: title.data,
                sourceUrl: movement.sourceUrl ?? "",
              },
            ]
          : [];
      }),
      verifiedKinds: new Set(verifiedFacts.map((fact) => fact.value.kind)),
    };
  }
}
