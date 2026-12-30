import { MAX_RESERVATIONS, type Reservation, RESERVATION_MINUTES } from "@music/schemas";
import { ApiUnavailableError, type GeneratorApi, ReservationExpiredError } from "./api-client.js";
import { type Llms, type SheetJob, newJob, resultOf, runPipeline } from "./pipeline.js";

/** Se renueva con margen: a la mitad de lo que dura una reserva. */
const RENEW_EVERY_MS = (RESERVATION_MINUTES * 60_000) / 2;
/** Sin trabajo, se vuelve a preguntar cada minuto: las peticiones llegan en cualquier momento. */
const IDLE_WAIT_MS = 60_000;
/** Con la API caída, se espera y se sigue, sin reiniciar el programa (F-22). */
const RETRY_WAIT_MS = 30_000;
const DELIVERY_ATTEMPTS = 3;

export type Log = (line: string) => void;
export type Sleep = (ms: number, signal: AbortSignal) => Promise<void>;

/** Espera, o termina antes si se para el programa. */
export const sleep: Sleep = (ms, signal) =>
  new Promise((resolve) => {
    if (signal.aborted) return resolve();
    const timer = setTimeout(done, ms);
    signal.addEventListener("abort", done, { once: true });
    function done() {
      clearTimeout(timer);
      signal.removeEventListener("abort", done);
      resolve();
    }
  });

export interface RunnerOptions {
  api: GeneratorApi;
  llms: Llms;
  log: Log;
  sleep?: Sleep;
  renewEveryMs?: number;
}

/**
 * El bucle del generador (F-22): reserva hasta 10 obras, las genera por tandas, las entrega y
 * vuelve a empezar. Mientras trabaja, renueva sus reservas; al pararse, las libera.
 */
export class Runner {
  readonly #options: RunnerOptions;
  readonly #stop = new AbortController();
  /** Las reservas que este programa tiene ahora: las que libera al pararse. */
  readonly #active = new Set<string>();

  constructor(options: RunnerOptions) {
    this.#options = options;
  }

  get activeReservations(): ReadonlySet<string> {
    return this.#active;
  }

  async run(): Promise<void> {
    const { log } = this.#options;
    const signal = this.#stop.signal;
    let idle = false;
    while (!signal.aborted) {
      let reservations: Reservation[];
      try {
        reservations = await this.#options.api.reserve(MAX_RESERVATIONS);
      } catch (error) {
        if (!(error instanceof ApiUnavailableError)) throw error;
        log(`${error.message}. Lo vuelvo a intentar en ${RETRY_WAIT_MS / 1000} s.`);
        await this.#sleep(RETRY_WAIT_MS);
        continue;
      }
      if (reservations.length === 0) {
        if (!idle) log("No hay fichas pendientes. Espero a que lleguen (Ctrl+C para parar).");
        idle = true;
        await this.#sleep(IDLE_WAIT_MS);
        continue;
      }
      idle = false;
      log(
        `Reservadas ${reservations.length}: ${reservations.map((r) => r.subject.code).join(", ")}`,
      );
      for (const reservation of reservations) this.#active.add(reservation.id);
      const renewal = setInterval(
        () => void this.renewAll(),
        this.#options.renewEveryMs ?? RENEW_EVERY_MS,
      );
      try {
        await this.#batch(reservations);
      } catch (error) {
        // Ollama caído o la API rechaza el token: no se sigue, y las obras vuelven a la cola.
        await this.stop();
        throw error;
      } finally {
        clearInterval(renewal);
      }
    }
  }

  /** Para el programa y libera sus reservas: las obras vuelven a la cola sin contar como fallidas. */
  async stop(): Promise<void> {
    this.#stop.abort();
    const ids = [...this.#active];
    this.#active.clear();
    await Promise.allSettled(ids.map((id) => this.#options.api.release(id)));
  }

  /** Renueva las reservas activas. Una que ya caducó se deja: la obra vuelve a la cola. */
  async renewAll(): Promise<void> {
    await Promise.all(
      [...this.#active].map(async (id) => {
        try {
          await this.#options.api.renew(id);
        } catch (error) {
          if (error instanceof ReservationExpiredError) this.#active.delete(id);
        }
      }),
    );
  }

  async #batch(reservations: readonly Reservation[]): Promise<void> {
    const { api, llms, log } = this.#options;
    const jobs: SheetJob[] = [];
    for (const reservation of reservations) {
      try {
        jobs.push(newJob(reservation.id, await api.context(reservation.id)));
      } catch (error) {
        if (!(error instanceof ReservationExpiredError || error instanceof ApiUnavailableError)) {
          throw error;
        }
        // Sin fuentes, la API ya la ha devuelto a la cola; si caducó, también está en la cola.
        log(`${reservation.subject.code}: no se puede preparar ahora (${error.message}).`);
        this.#active.delete(reservation.id);
      }
    }
    if (jobs.length === 0) return;

    log(`Generando ${jobs.length} fichas…`);
    await runPipeline(jobs, llms);

    for (const job of jobs) {
      if (this.#stop.signal.aborted) return;
      if (!this.#active.has(job.reservationId)) {
        log(`${job.context.work.code}: la reserva caducó; la obra vuelve a la cola.`);
        continue;
      }
      await this.#deliver(job);
      this.#active.delete(job.reservationId);
    }
  }

  async #deliver(job: SheetJob): Promise<void> {
    const { api, llms, log } = this.#options;
    const code = job.context.work.code;
    const result = resultOf(job, llms);
    for (let attempt = 1; attempt <= DELIVERY_ATTEMPTS; attempt++) {
      try {
        const response = await api.deliver(job.reservationId, result);
        if (response.status === "FAILED") {
          log(
            `${code}: fallida (${result.outcome === "FAILED" ? result.reason : "el servidor no aceptó ninguna afirmación"}).`,
          );
        } else {
          log(
            `${code}: publicada. El servidor quitó ${response.discardedClaims} afirmaciones y ${response.discardedFacts} datos; catalán ${response.translationKept ? "guardado" : "descartado"}.`,
          );
        }
        return;
      } catch (error) {
        if (error instanceof ReservationExpiredError) {
          log(`${code}: la reserva caducó antes de entregarla; la obra vuelve a la cola.`);
          return;
        }
        if (!(error instanceof ApiUnavailableError)) throw error;
        if (attempt === DELIVERY_ATTEMPTS) {
          // Sin entregar, la reserva caduca y la obra vuelve a la cola. El programa sigue (F-22).
          log(`${code}: no se ha podido entregar (${error.message}); la obra vuelve a la cola.`);
          return;
        }
        // Entregar dos veces no duplica nada (F-22): se puede repetir sin miedo.
        await this.#sleep(RETRY_WAIT_MS);
      }
    }
  }

  #sleep(ms: number): Promise<void> {
    return (this.#options.sleep ?? sleep)(ms, this.#stop.signal);
  }
}
