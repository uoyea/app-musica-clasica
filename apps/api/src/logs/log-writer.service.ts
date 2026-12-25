import { Injectable, type OnModuleDestroy } from "@nestjs/common";
import { PrismaService } from "../prisma/prisma.service.js";
import { type LogRow, type PinoRecord, toLogRow } from "./log-record.js";

/** Cada cuánto se guardan los logs pendientes, y cuántos hacen que se guarden ya. */
const FLUSH_INTERVAL_MS = 2000;
const BATCH_SIZE = 100;
/** Si la base de datos no responde, no se acumulan sin límite en memoria. */
const MAX_PENDING = 1000;

/**
 * Guarda los logs en `app_logs` por lotes y sin bloquear las peticiones. Si la base de datos falla,
 * ese lote se pierde, la app sigue y el aviso sale por la consola (F-18).
 */
@Injectable()
export class LogWriterService implements OnModuleDestroy {
  #pending: LogRow[] = [];
  #flushing: Promise<void> = Promise.resolve();
  readonly #timer: NodeJS.Timeout;

  /** Destino de pino: recibe cada línea en JSON. */
  readonly stream = { write: (line: string) => this.#accept(line) };

  constructor(private readonly prisma: PrismaService) {
    this.#timer = setInterval(() => void this.flush(), FLUSH_INTERVAL_MS);
    this.#timer.unref();
  }

  enqueue(row: LogRow): void {
    if (this.#pending.length >= MAX_PENDING) this.#pending.shift();
    this.#pending.push(row);
    if (this.#pending.length >= BATCH_SIZE) void this.flush();
  }

  /** Guarda lo pendiente. Nunca falla: si no puede, lo dice por la consola. */
  flush(): Promise<void> {
    this.#flushing = this.#flushing.then(async () => {
      // pino-http escribe el log de la petición justo después de responder.
      await new Promise((resolve) => setImmediate(resolve));
      while (this.#pending.length > 0) {
        const batch = this.#pending.splice(0, BATCH_SIZE);
        try {
          await this.prisma.appLog.createMany({ data: batch });
        } catch (error) {
          // No va por el logger: volvería a esta misma cola.
          const reason = error instanceof Error ? error.name : "error desconocido";
          process.stderr.write(
            `No se pudieron guardar ${batch.length} logs en app_logs (${reason})\n`,
          );
        }
      }
    });
    return this.#flushing;
  }

  async onModuleDestroy(): Promise<void> {
    clearInterval(this.#timer);
    await this.flush();
  }

  #accept(line: string): void {
    let record: unknown;
    try {
      record = JSON.parse(line);
    } catch {
      return;
    }
    if (typeof record !== "object" || record === null) return;
    const row = toLogRow(record as PinoRecord);
    if (row !== null) this.enqueue(row);
  }
}
