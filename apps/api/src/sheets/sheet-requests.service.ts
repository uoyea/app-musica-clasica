import { HttpStatus, Injectable, Logger } from "@nestjs/common";
import {
  type AdminSheetRequestList,
  type EffectiveRole,
  type Locale,
  PAGE_SIZE,
  type SheetRequestState,
  workSlug,
} from "@music/schemas";
import type { AuthContext } from "../auth/auth.decorators.js";
import { AppException } from "../common/app-exception.js";
import type { Prisma } from "../generated/prisma/client.js";
import { PrismaService } from "../prisma/prisma.service.js";
import { composerName, workTitle } from "../search/search.service.js";
import { OPEN_STATUSES, workSheetStatus } from "./sheet-status.js";
import { MAX_PENDING_REQUESTS } from "./sheets-config.js";

type Tx = Prisma.TransactionClient;

const limitFor = (role: EffectiveRole) => (role === "SUPERADMIN" ? null : MAX_PENDING_REQUESTS);

/**
 * Peticiones de fichas (F-03, parte 1) y su cola (F-22). Pedir una ficha solo la deja en la cola:
 * no llama a la IA ni a ninguna fuente externa, y no cuenta en el tope diario de IA.
 */
@Injectable()
export class SheetRequestsService {
  readonly #logger = new Logger(SheetRequestsService.name);

  constructor(private readonly prisma: PrismaService) {}

  /** Lo que ve la persona de la sesión: si ya la ha pedido y cuántas tiene pendientes. */
  async state(auth: AuthContext, code: string): Promise<SheetRequestState> {
    const workId = await this.#workId(code);
    return this.#state(this.prisma, auth, workId);
  }

  /**
   * Pide la ficha o se suma a la petición que ya existe. Pedirla otra vez no duplica nada. Dos
   * bloqueos, siempre en el mismo orden (obra y después persona), evitan que dos peticiones a la
   * vez creen dos trabajos de la misma obra o pasen del máximo de pendientes.
   */
  async request(auth: AuthContext, code: string): Promise<SheetRequestState> {
    const workId = await this.#workId(code);
    return this.prisma.$transaction(async (tx) => {
      await tx.$executeRaw`SELECT pg_advisory_xact_lock(hashtext(${`sheet-work:${workId}`}))`;
      await tx.$executeRaw`SELECT pg_advisory_xact_lock(hashtext(${`sheet-user:${auth.userId}`}))`;

      const item = await tx.generationItem.findFirst({
        where: { subjectType: "WORK", subjectId: workId, status: { in: OPEN_STATUSES } },
        select: {
          id: true,
          requests: { where: { userId: auth.userId }, select: { userId: true } },
        },
      });
      if (item !== null && item.requests.length > 0) return this.#state(tx, auth, workId);

      const limit = limitFor(auth.role);
      if (limit !== null && (await this.#pendingOf(tx, auth.userId)) >= limit) {
        throw new AppException("REQUEST_LIST_FULL", HttpStatus.CONFLICT);
      }
      const itemId =
        item?.id ??
        (
          await tx.generationItem.create({
            data: { origin: "REQUEST", subjectType: "WORK", subjectId: workId },
            select: { id: true },
          })
        ).id;
      await tx.sheetRequest.create({ data: { itemId, userId: auth.userId } });
      this.#logger.log({ event: "SHEET_REQUESTED", itemId }, "Ficha pedida");
      return this.#state(tx, auth, workId);
    });
  }

  /**
   * Las peticiones abiertas, primero las que quieren más personas y, a igualdad, la más antigua
   * (F-22). Dice cuántas personas, nunca quiénes.
   */
  async adminList(page: number, locale: Locale): Promise<AdminSheetRequestList> {
    const where = {
      origin: "REQUEST",
      subjectType: "WORK",
      status: { in: OPEN_STATUSES },
    } satisfies Prisma.GenerationItemWhereInput;
    const [total, rows] = await Promise.all([
      this.prisma.generationItem.count({ where }),
      this.prisma.generationItem.findMany({
        where,
        select: {
          id: true,
          subjectId: true,
          status: true,
          createdAt: true,
          _count: { select: { requests: true } },
        },
        orderBy: [{ requests: { _count: "desc" } }, { createdAt: "asc" }, { id: "asc" }],
        skip: (page - 1) * PAGE_SIZE,
        take: PAGE_SIZE,
      }),
    ]);
    const works = await this.prisma.work.findMany({
      where: { id: { in: rows.map((row) => row.subjectId) } },
      include: { composer: true },
    });
    const byId = new Map(works.map((work) => [work.id, work]));
    return {
      items: rows.flatMap((row) => {
        const work = byId.get(row.subjectId);
        if (work === undefined) return [];
        const composer = composerName(work.composer, locale);
        const title = workTitle(work, locale);
        return [
          {
            id: row.id,
            work: { code: work.shortCode, slug: workSlug(composer, title), title, composer },
            people: row._count.requests,
            requestedAt: row.createdAt.toISOString(),
            status: row.status as "PENDING" | "RESERVED" | "FAILED",
          },
        ];
      }),
      page,
      pageSize: PAGE_SIZE,
      total,
    };
  }

  /**
   * Vuelve a poner en la cola una petición fallida (F-22). Mientras tanto, para el público sigue
   * «Pendiente» (F-03).
   */
  async retry(itemId: string): Promise<void> {
    const { count } = await this.prisma.generationItem.updateMany({
      where: { id: itemId, origin: "REQUEST", status: "FAILED" },
      data: {
        status: "PENDING",
        failureReason: null,
        finishedAt: null,
        reservationId: null,
        reservedUntil: null,
      },
    });
    if (count === 0) throw new AppException("REQUEST_NOT_FOUND", HttpStatus.NOT_FOUND);
    this.#logger.log({ event: "SHEET_REQUEST_RETRIED", itemId }, "Petición reintentada");
  }

  /**
   * Descarta una petición abierta y avisa a quienes la pidieron, que pueden volver a pedirla
   * (F-22). Una que se está generando ahora mismo no se descarta.
   */
  async discard(itemId: string): Promise<void> {
    await this.prisma.$transaction(async (tx) => {
      const item = await tx.generationItem.findFirst({
        where: { id: itemId, origin: "REQUEST", status: { in: ["PENDING", "FAILED"] } },
        select: { id: true, subjectId: true, requests: { select: { userId: true } } },
      });
      if (item === null) throw new AppException("REQUEST_NOT_FOUND", HttpStatus.NOT_FOUND);
      await tx.generationItem.update({
        where: { id: item.id },
        data: { status: "DISCARDED", finishedAt: new Date() },
      });
      await tx.notice.createMany({
        data: item.requests.map(({ userId }) => ({
          userId,
          type: "SHEET_DISCARDED",
          workId: item.subjectId,
        })),
      });
    });
    this.#logger.log({ event: "SHEET_REQUEST_DISCARDED", itemId }, "Petición descartada");
  }

  async #workId(code: string): Promise<string> {
    const work = await this.prisma.work.findUnique({
      where: { shortCode: code },
      select: { id: true },
    });
    if (work === null) throw new AppException("WORK_NOT_FOUND", HttpStatus.NOT_FOUND);
    return work.id;
  }

  /** Sus fichas pendientes: las peticiones que siguen en la cola, sean de obras o compositores. */
  #pendingOf(db: Tx, userId: string): Promise<number> {
    return db.sheetRequest.count({
      where: { userId, item: { status: { in: OPEN_STATUSES } } },
    });
  }

  async #state(db: Tx, auth: AuthContext, workId: string): Promise<SheetRequestState> {
    const [sheetStatus, mine, pending] = await Promise.all([
      workSheetStatus(db, workId),
      db.sheetRequest.count({
        where: {
          userId: auth.userId,
          item: { subjectType: "WORK", subjectId: workId, status: { in: OPEN_STATUSES } },
        },
      }),
      this.#pendingOf(db, auth.userId),
    ]);
    return { sheetStatus, requested: mine > 0, pending, limit: limitFor(auth.role) };
  }
}
