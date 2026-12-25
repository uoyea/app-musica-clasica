import { HttpStatus, Injectable } from "@nestjs/common";
import {
  type ClientLog,
  type LogDetail,
  type LogList,
  type LogSummary,
  type LogsQuery,
  PAGE_SIZE,
} from "@music/schemas";
import { AppException } from "../common/app-exception.js";
import type { AppLog, Prisma } from "../generated/prisma/client.js";
import { PrismaService } from "../prisma/prisma.service.js";
import { clientLogRow } from "./log-record.js";
import { LogWriterService } from "./log-writer.service.js";

/** Consulta de los logs en el panel y recogida de los errores del navegador. */
@Injectable()
export class LogsService {
  constructor(
    private readonly prisma: PrismaService,
    private readonly writer: LogWriterService,
  ) {}

  /** No espera a guardarlo: va con el siguiente lote. */
  recordClientError(log: ClientLog): void {
    this.writer.enqueue(clientLogRow(log));
  }

  async list({ from, to, level, source, requestId, page }: LogsQuery): Promise<LogList> {
    const where: Prisma.AppLogWhereInput = {
      createdAt: { gte: new Date(from), lte: new Date(to) },
      level,
      source,
      requestId,
    };
    const [rows, total] = await Promise.all([
      this.prisma.appLog.findMany({
        where,
        omit: { stack: true, meta: true },
        orderBy: [{ createdAt: "desc" }, { id: "desc" }],
        skip: (page - 1) * PAGE_SIZE,
        take: PAGE_SIZE,
      }),
      this.prisma.appLog.count({ where }),
    ]);
    return { items: rows.map(toSummary), page, pageSize: PAGE_SIZE, total };
  }

  async detail(id: string): Promise<LogDetail> {
    const log = await this.prisma.appLog.findUnique({ where: { id } });
    if (log === null) throw new AppException("LOG_NOT_FOUND", HttpStatus.NOT_FOUND);
    const meta = log.meta;
    return {
      ...toSummary(log),
      stack: log.stack,
      meta: typeof meta === "object" && meta !== null && !Array.isArray(meta) ? meta : null,
    };
  }
}

function toSummary(log: Omit<AppLog, "stack" | "meta">): LogSummary {
  return {
    id: log.id,
    createdAt: log.createdAt.toISOString(),
    level: log.level,
    source: log.source,
    context: log.context,
    message: log.message,
    requestId: log.requestId,
    userId: log.userId,
    method: log.method,
    path: log.path,
    status: log.status,
    durationMs: log.durationMs,
  };
}
