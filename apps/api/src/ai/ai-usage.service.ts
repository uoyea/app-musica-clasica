import {
  Injectable,
  Logger,
  type OnApplicationBootstrap,
  type OnModuleDestroy,
} from "@nestjs/common";
import type { SpentEntry, UsageEntry, UsageStore } from "@music/ai";
import { LOG_RETENTION_DAYS } from "@music/schemas";
import { PrismaService } from "../prisma/prisma.service.js";

const DAY_MS = 24 * 60 * 60 * 1000;

/**
 * Lo gastado con cada proveedor de IA, en `ai_usage`, para contar la cuota entre reinicios y entre
 * instancias. No guarda quién hizo la petición. Borra lo de más de 90 días al arrancar y después
 * cada 24 horas, como los logs técnicos (ADR 0007).
 */
@Injectable()
export class AiUsageService implements UsageStore, OnApplicationBootstrap, OnModuleDestroy {
  readonly #logger = new Logger(AiUsageService.name);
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

  async record(entry: UsageEntry): Promise<void> {
    await this.prisma.aiUsage.create({ data: entry });
  }

  entriesSince(provider: string, since: Date): Promise<SpentEntry[]> {
    return this.prisma.aiUsage.findMany({
      where: { provider, createdAt: { gte: since } },
      select: { model: true, inputTokens: true, outputTokens: true, createdAt: true },
      orderBy: { createdAt: "asc" },
    });
  }

  /** Devuelve cuántas filas ha borrado. Si falla, lo avisa y lo intentará en la siguiente vuelta. */
  async purgeExpired(now = new Date()): Promise<number> {
    try {
      const limit = new Date(now.getTime() - LOG_RETENTION_DAYS * DAY_MS);
      const { count } = await this.prisma.aiUsage.deleteMany({
        where: { createdAt: { lt: limit } },
      });
      return count;
    } catch (error) {
      this.#logger.warn(`No se pudo borrar el gasto de IA caducado: ${String(error)}`);
      return 0;
    }
  }
}
