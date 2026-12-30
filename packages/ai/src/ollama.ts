import { z } from "zod";
import { LlmInvalidResponseError, LlmUnavailableError } from "./errors.js";
import { responseJsonSchema } from "./estimate.js";
import {
  type LlmModels,
  type LlmProvider,
  type LlmRequest,
  type LlmResult,
  kindOf,
} from "./llm-provider.js";

/** Una respuesta larga de un modelo local, con el modelo recién cargado, tarda minutos. */
export const OLLAMA_TIMEOUT_MS = 5 * 60_000;

/**
 * La ventana de contexto que se pide en cada petición. Ollama carga los modelos con 4.096 tokens y
 * la entrada del generador puede llegar a unos 6.000 (12 fragmentos de hasta 512): con esta caben
 * la entrada y la respuesta más larga.
 */
export const OLLAMA_CONTEXT_TOKENS = 16_384;

/** Lo que se lee de `/api/chat`. El resto de campos se ignora. */
const ChatSchema = z.object({
  message: z.object({ content: z.string() }),
  done_reason: z.string().optional(),
  prompt_eval_count: z.number().int().nonnegative().optional(),
  eval_count: z.number().int().nonnegative().optional(),
});

/** Ollama solo se usa en el propio PC (F-22): nunca por la red. */
export function isLocalUrl(value: string): boolean {
  try {
    const { hostname } = new URL(value);
    return hostname === "localhost" || hostname === "127.0.0.1" || hostname === "[::1]";
  } catch {
    return false;
  }
}

export interface OllamaOptions {
  url: string;
  models: LlmModels;
  fetch?: typeof fetch;
  timeoutMs?: number;
}

/**
 * Ollama con su API propia (`/api/chat`), solo en `localhost`. La compatible con OpenAI no deja
 * elegir la ventana de contexto en cada petición (ADR 0014). El razonamiento va apagado: gasta la
 * ventana y deja la respuesta vacía. Ollama cumple el esquema, pero se valida igual.
 */
export class OllamaProvider implements LlmProvider {
  readonly name = "ollama";
  readonly models: LlmModels;
  readonly #url: string;
  readonly #fetch: typeof fetch;
  readonly #timeoutMs: number;

  constructor(options: OllamaOptions) {
    if (!isLocalUrl(options.url)) throw new Error("OLLAMA_URL tiene que ser de localhost");
    this.models = options.models;
    this.#url = new URL("/api/chat", options.url).toString();
    this.#fetch = options.fetch ?? fetch;
    this.#timeoutMs = options.timeoutMs ?? OLLAMA_TIMEOUT_MS;
  }

  async generate<T>(request: LlmRequest<T>): Promise<LlmResult<T>> {
    const model = this.models[kindOf(request)];
    const response = await this.#send(this.#body(request, model));
    if (!response.ok) {
      throw new LlmUnavailableError(
        response.status === 404 ? "MODEL_NOT_FOUND" : "HTTP_ERROR",
        response.status,
      );
    }

    const chat = ChatSchema.safeParse(await response.json().catch(() => null));
    if (!chat.success) throw new LlmUnavailableError("BAD_RESPONSE", response.status);

    const usage = {
      model,
      inputTokens: chat.data.prompt_eval_count ?? 0,
      outputTokens: chat.data.eval_count ?? 0,
    };
    // Cortada por el límite, el JSON queda a medias aunque a veces se pueda leer.
    if (chat.data.done_reason === "length") throw new LlmInvalidResponseError(usage);
    const data = request.schema.safeParse(parseJson(chat.data.message.content));
    if (!data.success) throw new LlmInvalidResponseError(usage);
    return { data: data.data, ...usage };
  }

  #body(request: LlmRequest<unknown>, model: string): Record<string, unknown> {
    const images = request.images ?? [];
    return {
      model,
      stream: false,
      think: false,
      format: responseJsonSchema(request.schema),
      options: { num_ctx: OLLAMA_CONTEXT_TOKENS, num_predict: request.maxOutputTokens },
      messages: [
        { role: "system", content: request.system },
        {
          role: "user",
          content: request.prompt,
          ...(images.length === 0 ? {} : { images: images.map((image) => image.base64) }),
        },
      ],
    };
  }

  async #send(body: Record<string, unknown>): Promise<Response> {
    try {
      return await this.#fetch(this.#url, {
        method: "POST",
        headers: { "content-type": "application/json" },
        body: JSON.stringify(body),
        signal: AbortSignal.timeout(this.#timeoutMs),
      });
    } catch (error) {
      // El error original puede llevar la petición: no se propaga.
      const timedOut = error instanceof DOMException && error.name === "TimeoutError";
      throw new LlmUnavailableError(timedOut ? "TIMEOUT" : "NETWORK");
    }
  }
}

function parseJson(content: string): unknown {
  try {
    return JSON.parse(content) as unknown;
  } catch {
    return undefined;
  }
}
