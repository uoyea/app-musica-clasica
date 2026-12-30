import { OPEN_REQUEST_STATUSES, type SheetStatus } from "@music/schemas";
import type { Prisma } from "../generated/prisma/client.js";

/** Los estados de un trabajo que sigue en la cola. Una petición fallida sigue «Pendiente». */
export const OPEN_STATUSES = [...OPEN_REQUEST_STATUSES];

/**
 * El estado de la ficha de una obra. Hasta la parte 2 de F-03 no hay fichas publicadas, así que
 * solo puede ser NONE o PENDING.
 */
export async function workSheetStatus(
  prisma: Prisma.TransactionClient,
  workId: string,
): Promise<SheetStatus> {
  const open = await prisma.generationItem.count({
    where: { subjectType: "WORK", subjectId: workId, status: { in: OPEN_STATUSES } },
  });
  return open > 0 ? "PENDING" : "NONE";
}
