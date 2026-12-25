import {
  Injectable,
  Logger,
  type OnApplicationBootstrap,
  type OnModuleDestroy,
} from "@nestjs/common";
import { LOG_RETENTION_DAYS } from "@music/schemas";
import { PrismaService } from "../prisma/prisma.service.js";

const DAY_MS = 24 * 60 * 60 * 1000;

/**
 * Borra los logs de más de 90 días al arrancar y después cada 24 horas, sin librería de tareas
 * programadas (ADR 0007). Con varias instancias, cada una borra: el resultado es el mismo.
 */
@Injectable()
export class LogRetentionService implements OnApplicationBootstrap, OnModuleDestroy {
  readonly #logger = new Logger(LogRetentionService.name);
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

  /** Devuelve cuántos ha borrado. Si falla, lo avisa y lo intentará en la siguiente vuelta. */
  async purgeExpired(now = new Date()): Promise<number> {
    try {
      const limit = new Date(now.getTime() - LOG_RETENTION_DAYS * DAY_MS);
      const { count } = await this.prisma.appLog.deleteMany({
        where: { createdAt: { lt: limit } },
      });
      return count;
    } catch (error) {
      this.#logger.warn(`No se pudieron borrar los logs caducados: ${String(error)}`);
      return 0;
    }
  }
}
