/**
 * Peticiones a las fuentes del catálogo, con buenos modales: se identifican con el User-Agent,
 * esperan entre una y otra, y si el servidor pide esperar (429 o 503), esperan lo que pide.
 * Solo hablan por HTTPS con los servidores de la lista: una dirección que llegue en una respuesta
 * nunca puede llevar a otro sitio.
 */

export class CatalogHttpError extends Error {
  constructor(
    message: string,
    readonly status?: number,
  ) {
    super(message);
    this.name = "CatalogHttpError";
  }
}

/** La respuesta pasa del tamaño permitido: no es un fallo de red, y no se reintenta. */
export class CatalogTooLargeError extends CatalogHttpError {
  constructor(host: string) {
    super(`Respuesta demasiado grande de ${host}`);
    this.name = "CatalogTooLargeError";
  }
}

export interface PoliteHttpOptions {
  userAgent: string;
  allowedHosts: readonly string[];
  /** Tiempo mínimo entre dos peticiones seguidas. */
  minIntervalMs: number;
  maxRetries?: number;
  timeoutMs?: number;
  /** Lo más que se espera si el servidor pide esperar. */
  maxWaitMs?: number;
  /** Lo más que puede ocupar una respuesta JSON. */
  maxJsonBytes?: number;
  fetch?: typeof fetch;
  sleep?: (ms: number) => Promise<void>;
  now?: () => number;
}

const RETRY_STATUSES = new Set([429, 500, 502, 503, 504]);
const MAX_JSON_BYTES = 50 * 1024 * 1024;

export class PoliteHttp {
  readonly #options: Required<PoliteHttpOptions>;
  #lastRequestAt = -Infinity;

  constructor(options: PoliteHttpOptions) {
    this.#options = {
      maxRetries: 3,
      timeoutMs: 120_000,
      maxWaitMs: 120_000,
      maxJsonBytes: MAX_JSON_BYTES,
      fetch: globalThis.fetch,
      sleep: (ms) => new Promise((resolve) => setTimeout(resolve, ms)),
      now: () => Date.now(),
      ...options,
    };
  }

  async getJson(url: URL, headers: Record<string, string> = {}): Promise<unknown> {
    const { bytes } = await this.#get(
      url,
      { Accept: "application/json", ...headers },
      this.#options.maxJsonBytes,
    );
    try {
      return JSON.parse(new TextDecoder().decode(bytes));
    } catch {
      throw new CatalogHttpError(`Respuesta que no es JSON de ${url.host}`);
    }
  }

  /** Para las imágenes: corta la descarga en cuanto pasa de `maxBytes`. */
  async getBytes(
    url: URL,
    maxBytes: number,
  ): Promise<{ bytes: Uint8Array; contentType: string | null }> {
    return this.#get(url, {}, maxBytes);
  }

  async #get(url: URL, headers: Record<string, string>, maxBytes: number) {
    this.#checkUrl(url);
    const { maxRetries, fetch, sleep } = this.#options;
    for (let attempt = 0; ; attempt++) {
      await this.#waitTurn();
      let response: Response;
      try {
        response = await fetch(url, {
          headers: { "User-Agent": this.#options.userAgent, ...headers },
          redirect: "error",
          signal: AbortSignal.timeout(this.#options.timeoutMs),
        });
      } catch (error) {
        if (attempt >= maxRetries) {
          throw new CatalogHttpError(`Sin respuesta de ${url.host}: ${describe(error)}`);
        }
        await sleep(this.#backoff(attempt));
        continue;
      }
      if (response.ok) {
        return {
          bytes: await readLimited(response, maxBytes, url),
          contentType: response.headers.get("content-type"),
        };
      }
      await response.body?.cancel();
      if (!RETRY_STATUSES.has(response.status) || attempt >= maxRetries) {
        throw new CatalogHttpError(`${url.host} respondió ${response.status}`, response.status);
      }
      await sleep(this.#retryAfter(response) ?? this.#backoff(attempt));
    }
  }

  #checkUrl(url: URL): void {
    if (url.protocol !== "https:" || !this.#options.allowedHosts.includes(url.hostname)) {
      throw new CatalogHttpError(`Dirección no permitida: ${url.protocol}//${url.hostname}`);
    }
  }

  async #waitTurn(): Promise<void> {
    const { minIntervalMs, now, sleep } = this.#options;
    const wait = this.#lastRequestAt + minIntervalMs - now();
    if (wait > 0) await sleep(wait);
    this.#lastRequestAt = now();
  }

  #backoff(attempt: number): number {
    return Math.min(1000 * 2 ** attempt, this.#options.maxWaitMs);
  }

  /** Retry-After puede venir en segundos o como fecha. */
  #retryAfter(response: Response): number | null {
    const value = response.headers.get("retry-after");
    if (value === null) return null;
    const seconds = Number(value);
    const ms = Number.isFinite(seconds) ? seconds * 1000 : Date.parse(value) - this.#options.now();
    if (!Number.isFinite(ms)) return null;
    return Math.min(Math.max(ms, 0), this.#options.maxWaitMs);
  }
}

async function readLimited(response: Response, maxBytes: number, url: URL): Promise<Uint8Array> {
  const declared = Number(response.headers.get("content-length"));
  if (Number.isFinite(declared) && declared > maxBytes) {
    await response.body?.cancel();
    throw new CatalogTooLargeError(url.host);
  }
  if (response.body === null) return new Uint8Array();
  const chunks: Uint8Array[] = [];
  let total = 0;
  for await (const chunk of response.body) {
    total += chunk.byteLength;
    if (total > maxBytes) throw new CatalogTooLargeError(url.host);
    chunks.push(chunk);
  }
  const bytes = new Uint8Array(total);
  let offset = 0;
  for (const chunk of chunks) {
    bytes.set(chunk, offset);
    offset += chunk.byteLength;
  }
  return bytes;
}

function describe(error: unknown): string {
  return error instanceof Error ? error.message : String(error);
}
