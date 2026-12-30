import type { Prisma, PrismaClient } from "../generated/prisma/client.js";
import { titleFacets } from "./title-facets.js";
import { scoringFromWikidata } from "./wikidata-scoring.js";

type Kind = "SCORING" | "FORM";
type AutoSource = "RULES" | "WIKIDATA";

/** Lo que hace falta de cada obra para calcular sus facetas. */
export interface WorkForFacets {
  id: string;
  /** El título original, el de la copia. */
  title: string;
  /** La instrumentación de Wikidata (P870). */
  instrumentation: readonly string[];
}

interface Desired {
  kind: Kind;
  value: string;
  source: AutoSource;
}

/**
 * Las facetas que salen de la copia (specs/facetas.md): la forma y la plantilla del título, y la
 * plantilla de Wikidata. Un valor que sale de las dos se guarda una vez, con la fuente del título.
 */
export function automaticFacets(work: WorkForFacets): Desired[] {
  const fromTitle = titleFacets(work.title);
  const facets: Desired[] = fromTitle.scoring.map((value) => ({
    kind: "SCORING",
    value,
    source: "RULES",
  }));
  for (const value of scoringFromWikidata(work.instrumentation)) {
    if (!fromTitle.scoring.includes(value))
      facets.push({ kind: "SCORING", value, source: "WIKIDATA" });
  }
  if (fromTitle.form !== null)
    facets.push({ kind: "FORM", value: fromTitle.form, source: "RULES" });
  return facets;
}

const BATCH = 5000;
const key = (workId: string, kind: string, value: string) => `${workId}|${kind}|${value}`;

/**
 * Deja las facetas automáticas (`RULES` y `WIKIDATA`) de estas obras como dice la copia,
 * escribiendo solo lo que cambia. Nunca toca las de la ficha (`SHEET`) ni las de un Admin
 * (`MANUAL`), y no pone automáticas de un tipo si un Admin ya ha corregido ese tipo.
 */
export async function syncWorkFacets(
  tx: Pick<PrismaClient, "workFacet">,
  works: readonly WorkForFacets[],
): Promise<void> {
  const ids = works.map((work) => work.id);
  const existing: Array<{ id: string; workId: string; kind: Kind; value: string; source: string }> =
    [];
  for (let i = 0; i < ids.length; i += BATCH) {
    existing.push(
      ...(await tx.workFacet.findMany({
        where: { workId: { in: ids.slice(i, i + BATCH) } },
        select: { id: true, workId: true, kind: true, value: true, source: true },
      })),
    );
  }
  const byKey = new Map(existing.map((row) => [key(row.workId, row.kind, row.value), row]));
  const manualKinds = new Set(
    existing.filter((row) => row.source === "MANUAL").map((row) => `${row.workId}|${row.kind}`),
  );

  const wanted = new Set<string>();
  const inserts: Prisma.WorkFacetCreateManyInput[] = [];
  const sourceChanges = new Map<AutoSource, string[]>([
    ["RULES", []],
    ["WIKIDATA", []],
  ]);
  for (const work of works) {
    for (const facet of automaticFacets(work)) {
      if (manualKinds.has(`${work.id}|${facet.kind}`)) continue;
      const id = key(work.id, facet.kind, facet.value);
      wanted.add(id);
      const row = byKey.get(id);
      if (row === undefined) inserts.push({ workId: work.id, ...facet });
      else if (
        row.source !== facet.source &&
        (row.source === "RULES" || row.source === "WIKIDATA")
      ) {
        sourceChanges.get(facet.source)!.push(row.id);
      }
    }
  }
  const deletes = existing
    .filter(
      (row) =>
        (row.source === "RULES" || row.source === "WIKIDATA") &&
        !wanted.has(key(row.workId, row.kind, row.value)),
    )
    .map((row) => row.id);

  for (let i = 0; i < deletes.length; i += BATCH) {
    await tx.workFacet.deleteMany({ where: { id: { in: deletes.slice(i, i + BATCH) } } });
  }
  for (const [source, rowIds] of sourceChanges) {
    for (let i = 0; i < rowIds.length; i += BATCH) {
      await tx.workFacet.updateMany({
        where: { id: { in: rowIds.slice(i, i + BATCH) } },
        data: { source },
      });
    }
  }
  for (let i = 0; i < inserts.length; i += BATCH) {
    await tx.workFacet.createMany({ data: inserts.slice(i, i + BATCH) });
  }
}
