import {
  LlmInvalidResponseError,
  LlmQuotaError,
  LlmRequestTooLargeError,
  LlmUnavailableError,
  type LlmUnavailableReason,
} from "./errors.js";
import { estimateInputTokens } from "./estimate.js";
import { type LlmProvider, type LlmRequest, type LlmResult, kindOf } from "./llm-provider.js";
import type { SpentEntry, UsageStore } from "./usage-store.js";

const MINUTE_MS = 60_000;
const DAY_MS = 24 * 60 * MINUTE_MS;
/** Por si el reloj y la base de datos no cuadran: no se espera para siempre. */
const MAX_WAITS = 5;

/** Una petición, con su respuesta, no puede pasar de esto, para que valga en los dos proveedores. */
export const MAX_REQUEST_TOKENS = 8000;
/** Una respuesta no válida se reintenta hasta 2 veces. */
export const MAX_INVALID_RETRIES = 2;

/** Quien espera la respuesta va antes que la cola. */
export type LlmPriority = "INTERACTIVE" | "QUEUE";

/** Groq: límites por modelo, por minuto y por día. El día se cuenta en las últimas 24 horas. */
export interface PerModelLimits {
  type: "PER_MODEL";
  requestsPerMinute: number;
  requestsPerDay: number;
  tokensPerMinute: number;
  tokensPerDay: number;
}

/** Cloudflare: neuronas al día entre todos los modelos, que se renuevan a las 00:00 UTC. */
export interface DailyNeuronLimits {
  type: "DAILY_NEURONS";
  neuronsPerDay: number;
  neuronsPerMillionTokens: Readonly<Record<string, { input: number; output: number }>>;
}

export type ProviderLimits = PerModelLimits | DailyNeuronLimits;

export interface RoutedProvider {
  provider: LlmProvider;
  limits: ProviderLimits;
}

export interface LlmRouterConfig {
  providers: readonly RoutedProvider[];
  /** Nombres de los proveedores, en el orden en que se prueban. Los que no estén se saltan. */
  order: Readonly<Record<LlmPriority, readonly string[]>>;
}

export interface RouterClock {
  now(): Date;
  sleep(ms: number): Promise<void>;
}

/** Los mensajes solo llevan proveedor, modelo y motivo: nunca el texto enviado ni la respuesta. */
export interface RouterLogger {
  warn(message: string): void;
  error(message: string): void;
}

export interface LlmRouterOptions extends LlmRouterConfig {
  store: UsageStore;
  clock?: RouterClock;
  logger?: RouterLogger;
}

export type RoutedResult<T> = LlmResult<T> & { provider: string };

type QuotaCheck =
  { type: "OK" } | { type: "WAIT"; ms: number } | { type: "EXHAUSTED"; retryAt: Date };

const systemClock: RouterClock = {
  now: () => new Date(),
  sleep: (ms) => new Promise((resolve) => setTimeout(resolve, ms)),
};
const silentLogger: RouterLogger = { warn: () => undefined, error: () => undefined };

const earliest = (a: Date | undefined, b: Date): Date => (a === undefined || b < a ? b : a);

/**
 * Elige proveedor según el orden y la cuota, valida, reintenta las respuestas no válidas y guarda
 * lo gastado. No envía una petición que se pasaría de la cuota: si es la del minuto, espera; si es
 * la del día, pasa al siguiente. Sin cuota en ninguno lanza `LlmQuotaError`, para dejar el trabajo
 * en la cola; con todos caídos, `LlmUnavailableError`.
 */
export class LlmRouter {
  readonly #providers: Map<string, RoutedProvider>;
  readonly #order: LlmRouterConfig["order"];
  readonly #store: UsageStore;
  readonly #clock: RouterClock;
  readonly #logger: RouterLogger;
  /** Hasta cuándo no se llama a un proveedor que ha respondido 429. */
  readonly #blockedUntil = new Map<string, Date>();

  constructor(options: LlmRouterOptions) {
    for (const { provider, limits } of options.providers) {
      if (limits.type !== "DAILY_NEURONS") continue;
      for (const model of Object.values(provider.models)) {
        if (!(model in limits.neuronsPerMillionTokens)) {
          throw new Error(`Falta el precio en neuronas del modelo ${model} de ${provider.name}`);
        }
      }
    }
    this.#providers = new Map(options.providers.map((p) => [p.provider.name, p]));
    this.#order = options.order;
    this.#store = options.store;
    this.#clock = options.clock ?? systemClock;
    this.#logger = options.logger ?? silentLogger;
  }

  async generate<T>(
    request: LlmRequest<T>,
    options: { priority: LlmPriority },
  ): Promise<RoutedResult<T>> {
    const inputTokens = estimateInputTokens(request);
    const estimate = inputTokens + request.maxOutputTokens;
    if (estimate > MAX_REQUEST_TOKENS) {
      throw new LlmRequestTooLargeError(estimate, MAX_REQUEST_TOKENS);
    }

    const candidates = this.#order[options.priority].flatMap((name) => {
      const routed = this.#providers.get(name);
      return routed ? [routed] : [];
    });
    if (candidates.length === 0) throw new LlmUnavailableError("NOT_CONFIGURED");

    const kind = kindOf(request);
    let attemptsLeft = MAX_INVALID_RETRIES + 1;
    let retryAt: Date | undefined;
    let unavailable: LlmUnavailableReason = "HTTP_ERROR";

    for (const { provider, limits } of candidates) {
      const model = provider.models[kind];
      let waits = 0;

      while (true) {
        const blocked = this.#blockedUntil.get(provider.name);
        if (blocked && blocked > this.#clock.now()) {
          retryAt = earliest(retryAt, blocked);
          break;
        }

        const quota = await this.#checkQuota(
          provider.name,
          model,
          limits,
          inputTokens,
          request.maxOutputTokens,
        );
        if (quota.type === "EXHAUSTED") {
          retryAt = earliest(retryAt, quota.retryAt);
          break;
        }
        if (quota.type === "WAIT") {
          if (++waits > MAX_WAITS) {
            retryAt = earliest(retryAt, new Date(this.#clock.now().getTime() + MINUTE_MS));
            break;
          }
          await this.#clock.sleep(quota.ms);
          continue;
        }

        try {
          const result = await provider.generate(request);
          await this.#record(provider.name, kind, result, true);
          return { ...result, provider: provider.name };
        } catch (error) {
          if (error instanceof LlmInvalidResponseError) {
            this.#logger.warn(`Respuesta de IA no válida de ${provider.name} (${model})`);
            await this.#record(provider.name, kind, error.usage, false);
            if (--attemptsLeft === 0) throw error;
            continue;
          }
          if (error instanceof LlmQuotaError) {
            this.#logger.warn(`${provider.name} sin cuota hasta ${error.retryAt.toISOString()}`);
            this.#blockedUntil.set(provider.name, error.retryAt);
            retryAt = earliest(retryAt, error.retryAt);
            break;
          }
          if (error instanceof LlmUnavailableError) {
            if (error.reason === "MODEL_NOT_FOUND") {
              this.#logger.error(`${provider.name} ya no tiene el modelo ${model}`);
            } else {
              this.#logger.warn(`${provider.name} no disponible (${error.message})`);
            }
            unavailable = error.reason;
            break;
          }
          throw error;
        }
      }
    }

    if (retryAt) throw new LlmQuotaError(retryAt);
    throw new LlmUnavailableError(unavailable);
  }

  async #checkQuota(
    provider: string,
    model: string,
    limits: ProviderLimits,
    inputTokens: number,
    maxOutputTokens: number,
  ): Promise<QuotaCheck> {
    const now = this.#clock.now();
    if (limits.type === "DAILY_NEURONS") {
      const dayStart = new Date(
        Date.UTC(now.getUTCFullYear(), now.getUTCMonth(), now.getUTCDate()),
      );
      const spent = await this.#store.entriesSince(provider, dayStart);
      const used = spent.reduce(
        (sum, e) => sum + neurons(limits, e.model, e.inputTokens, e.outputTokens),
        0,
      );
      if (used + neurons(limits, model, inputTokens, maxOutputTokens) > limits.neuronsPerDay) {
        return { type: "EXHAUSTED", retryAt: new Date(dayStart.getTime() + DAY_MS) };
      }
      return { type: "OK" };
    }

    const nowMs = now.getTime();
    const spent = (await this.#store.entriesSince(provider, new Date(nowMs - DAY_MS)))
      .filter((e) => e.model === model && e.createdAt.getTime() > nowMs - DAY_MS)
      .sort((a, b) => a.createdAt.getTime() - b.createdAt.getTime());
    const estimate = inputTokens + maxOutputTokens;

    if (
      spent.length + 1 > limits.requestsPerDay ||
      tokens(spent) + estimate > limits.tokensPerDay
    ) {
      const oldest = spent[0]?.createdAt ?? now;
      return { type: "EXHAUSTED", retryAt: new Date(oldest.getTime() + DAY_MS) };
    }

    const lastMinute = spent.filter((e) => e.createdAt.getTime() > nowMs - MINUTE_MS);
    if (
      lastMinute.length + 1 > limits.requestsPerMinute ||
      tokens(lastMinute) + estimate > limits.tokensPerMinute
    ) {
      const oldest = lastMinute[0]?.createdAt.getTime() ?? nowMs;
      return { type: "WAIT", ms: Math.max(1, oldest + MINUTE_MS - nowMs) };
    }
    return { type: "OK" };
  }

  /** Si no se puede guardar, la respuesta vale igual: se avisa y sigue. */
  async #record(
    provider: string,
    kind: ReturnType<typeof kindOf>,
    usage: { model: string; inputTokens: number; outputTokens: number },
    success: boolean,
  ): Promise<void> {
    try {
      await this.#store.record({
        provider,
        model: usage.model,
        kind,
        inputTokens: usage.inputTokens,
        outputTokens: usage.outputTokens,
        success,
        createdAt: this.#clock.now(),
      });
    } catch {
      this.#logger.warn(`No se pudo guardar el gasto de IA de ${provider}`);
    }
  }
}

const tokens = (entries: readonly SpentEntry[]): number =>
  entries.reduce((sum, e) => sum + e.inputTokens + e.outputTokens, 0);

/** Un modelo sin precio (de una configuración anterior) cuenta con el más caro, por prudencia. */
function neurons(limits: DailyNeuronLimits, model: string, input: number, output: number): number {
  const rates = Object.values(limits.neuronsPerMillionTokens);
  const rate = limits.neuronsPerMillionTokens[model] ?? {
    input: Math.max(...rates.map((r) => r.input)),
    output: Math.max(...rates.map((r) => r.output)),
  };
  return (input * rate.input + output * rate.output) / 1_000_000;
}
