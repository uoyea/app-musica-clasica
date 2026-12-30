import { OPEN_REQUEST_STATUSES, type SheetStatus } from "@music/schemas";
import type { Prisma } from "../generated/prisma/client.js";

/** Los estados de un trabajo que sigue en la cola. Una petición fallida sigue «Pendiente». */
export const OPEN_STATUSES = [...OPEN_REQUEST_STATUSES];

/** Las secciones que ve el público (F-03): las demás no cuentan como ficha. */
export const PUBLIC_CONTENT_STATUSES = ["UNREVIEWED", "REVIEWED"] as const;

/** De estas obras, las que ya tienen ficha publicada. */
export async function worksWithSheet(
  prisma: Prisma.TransactionClient,
  workIds: readonly string[],
): Promise<Set<string>> {
  if (workIds.length === 0) return new Set();
  const rows = await prisma.generatedContent.findMany({
    where: {
      subjectType: "WORK",
      subjectId: { in: [...workIds] },
      status: { in: [...PUBLIC_CONTENT_STATUSES] },
    },
    select: { subjectId: true },
    distinct: ["subjectId"],
  });
  return new Set(rows.map((row) => row.subjectId));
}

/**
 * El estado de la ficha de una obra. Con ficha publicada es READY, aunque se esté regenerando:
 * mientras tanto se sigue viendo la anterior (F-03).
 */
export async function workSheetStatus(
  prisma: Prisma.TransactionClient,
  workId: string,
): Promise<SheetStatus> {
  if ((await worksWithSheet(prisma, [workId])).size > 0) return "READY";
  const open = await prisma.generationItem.count({
    where: { subjectType: "WORK", subjectId: workId, status: { in: OPEN_STATUSES } },
  });
  return open > 0 ? "PENDING" : "NONE";
}
