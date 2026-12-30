import {
  HttpStatus,
  Injectable,
  Logger,
  type OnApplicationBootstrap,
  type OnModuleDestroy,
} from "@nestjs/common";
import {
  type Locale,
  MAX_NOTICES,
  NOTICE_RETENTION_DAYS,
  type NoticeList,
  workSlug,
} from "@music/schemas";
import { AppException } from "../common/app-exception.js";
import { PrismaService } from "../prisma/prisma.service.js";
import { composerName, workTitle } from "../search/search.service.js";

const DAY_MS = 24 * 60 * 60 * 1000;

/**
 * Avisos dentro de la app (F-03): siempre los de la persona de la sesión. Se borran con la cuenta,
 * en cascada, y a los 90 días: al arrancar y después cada 24 horas, como los logs (ADR 0007).
 */
@Injectable()
export class NoticesService implements OnApplicationBootstrap, OnModuleDestroy {
  readonly #logger = new Logger(NoticesService.name);
  #timer: NodeJS.Timeout | undefined;

  constructor(private readonly prisma: PrismaService) {}

  onApplicationBootstrap(): void {
    void this.purgeExpired();
    this.#timer = setInterval(() => void this.purgeExpired(), DAY_MS);
    this.#timer.unref();
  }

  onModuleDestroy(): void {
    clearInterval(this.#timer);
  }

  /** Sus avisos sin leer, los más nuevos primero. */
  async unread(userId: string, locale: Locale): Promise<NoticeList> {
    const rows = await this.prisma.notice.findMany({
      where: { userId, readAt: null },
      include: { work: { include: { composer: true } } },
      orderBy: [{ createdAt: "desc" }, { id: "desc" }],
      take: MAX_NOTICES,
    });
    return {
      items: rows.map((row) => {
        const title = workTitle(row.work, locale);
        return {
          id: row.id,
          type: row.type,
          work: {
            code: row.work.shortCode,
            slug: workSlug(composerName(row.work.composer, locale), title),
            title,
          },
          createdAt: row.createdAt.toISOString(),
        };
      }),
    };
  }

  /** El aviso de otra persona no existe para quien lo pide: 404 y no cambia nada. */
  async markRead(userId: string, id: string): Promise<void> {
    const { count } = await this.prisma.notice.updateMany({
      where: { id, userId, readAt: null },
      data: { readAt: new Date() },
    });
    if (count > 0) return;
    const exists = await this.prisma.notice.count({ where: { id, userId } });
    if (exists === 0) throw new AppException("NOT_FOUND", HttpStatus.NOT_FOUND);
  }

  /** Devuelve cuántos ha borrado. Si falla, lo avisa y lo intentará en la siguiente vuelta. */
  async purgeExpired(now = new Date()): Promise<number> {
    try {
      const limit = new Date(now.getTime() - NOTICE_RETENTION_DAYS * DAY_MS);
      const { count } = await this.prisma.notice.deleteMany({
        where: { createdAt: { lt: limit } },
      });
      return count;
    } catch (error) {
      this.#logger.warn(`No se pudieron borrar los avisos caducados: ${String(error)}`);
      return 0;
    }
  }
}
