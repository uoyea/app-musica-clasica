import { z } from "zod";
import { LlmInvalidResponseError, LlmQuotaError, LlmUnavailableError } from "./errors.js";
import { responseJsonSchema } from "./estimate.js";
import {
  type LlmModels,
  type LlmProvider,
  type LlmRequest,
  type LlmResult,
  kindOf,
} from "./llm-provider.js";

/** Cada petición espera como máximo esto. */
export const REQUEST_TIMEOUT_MS = 60_000;
/** Si un 429 no dice cuánto esperar. */
const DEFAULT_RETRY_AFTER_MS = 60_000;

/** Lo que se lee de una respuesta de chat. El resto de campos se ignora. */
const ChatCompletionSchema = z.object({
  choices: z
    .array(z.object({ message: z.object({ content: z.string().nullable().optional() }) }))
    .min(1),
  usage: z.object({
    prompt_tokens: z.number().int().nonnegative(),
    completion_tokens: z.number().int().nonnegative(),
  }),
});

const ErrorBodySchema = z.object({ error: z.object({ code: z.unknown().optional() }) });

export interface OpenAiCompatibleOptions {
  name: string;
  url: string;
  apiKey: string;
  models: LlmModels;
  /** Si el proveedor garantiza que la respuesta cumple el esquema. */
  strictSchema: boolean;
  fetch?: typeof fetch;
  timeoutMs?: number;
  now?: () => Date;
}

/**
 * Groq y Cloudflare con su API compatible con la de OpenAI, con `fetch`. Hace una sola petición:
 * los reintentos y el cambio de proveedor los decide `LlmRouter`.
 */
export class OpenAiCompatibleProvider implements LlmProvider {
  readonly name: string;
  readonly models: LlmModels;
  readonly #options: OpenAiCompatibleOptions;

  constructor(options: OpenAiCompatibleOptions) {
    this.name = options.name;
    this.models = options.models;
    this.#options = options;
  }

  async generate<T>(request: LlmRequest<T>): Promise<LlmResult<T>> {
    const model = this.models[kindOf(request)];
    const response = await this.#send(this.#body(request, model));

    if (response.status === 429) {
      throw new LlmQuotaError(this.#retryAt(response.headers.get("retry-after")));
    }
    if (!response.ok) {
      const modelGone =
        response.status === 404 || (await this.#errorCode(response)) === "model_not_found";
      throw new LlmUnavailableError(modelGone ? "MODEL_NOT_FOUND" : "HTTP_ERROR", response.status);
    }

    const completion = ChatCompletionSchema.safeParse(await response.json().catch(() => null));
    if (!completion.success) throw new LlmUnavailableError("BAD_RESPONSE", response.status);

    const usage = {
      model,
      inputTokens: completion.data.usage.prompt_tokens,
      outputTokens: completion.data.usage.completion_tokens,
    };
    const data = request.schema.safeParse(parseJson(completion.data.choices[0]?.message.content));
    if (!data.success) throw new LlmInvalidResponseError(usage);
    return { data: data.data, ...usage };
  }

  #body(request: LlmRequest<unknown>, model: string): Record<string, unknown> {
    const images = request.images ?? [];
    const content =
      images.length === 0
        ? request.prompt
        : [
            { type: "text", text: request.prompt },
            ...images.map((image) => ({
              type: "image_url",
              image_url: { url: `data:${image.mediaType};base64,${image.base64}` },
            })),
          ];
    // Nunca se envía `user` ni ningún dato de quien lo pide.
    return {
      model,
      messages: [
        { role: "system", content: request.system },
        { role: "user", content },
      ],
      response_format: {
        type: "json_schema",
        json_schema: {
          name: "response",
          ...(this.#options.strictSchema ? { strict: true } : {}),
          schema: responseJsonSchema(request.schema),
        },
      },
      max_completion_tokens: request.maxOutputTokens,
    };
  }

  async #send(body: Record<string, unknown>): Promise<Response> {
    const fetchImpl = this.#options.fetch ?? fetch;
    try {
      return await fetchImpl(this.#options.url, {
        method: "POST",
        headers: {
          authorization: `Bearer ${this.#options.apiKey}`,
          "content-type": "application/json",
        },
        body: JSON.stringify(body),
        signal: AbortSignal.timeout(this.#options.timeoutMs ?? REQUEST_TIMEOUT_MS),
      });
    } catch (error) {
      // El error original puede llevar la petición: no se propaga.
      const timedOut = error instanceof DOMException && error.name === "TimeoutError";
      throw new LlmUnavailableError(timedOut ? "TIMEOUT" : "NETWORK");
    }
  }

  async #errorCode(response: Response): Promise<unknown> {
    const body = ErrorBodySchema.safeParse(await response.json().catch(() => null));
    return body.success ? body.data.error.code : undefined;
  }

  /** `retry-after` en segundos o como fecha HTTP. */
  #retryAt(header: string | null): Date {
    const now = (this.#options.now ?? (() => new Date()))().getTime();
    const seconds = Number(header);
    if (header !== null && header.trim() !== "" && Number.isFinite(seconds) && seconds >= 0) {
      return new Date(now + seconds * 1000);
    }
    const date = header === null ? Number.NaN : Date.parse(header);
    return new Date(Number.isNaN(date) ? now + DEFAULT_RETRY_AFTER_MS : Math.max(date, now));
  }
}

function parseJson(content: string | null | undefined): unknown {
  if (typeof content !== "string") return undefined;
  try {
    return JSON.parse(content) as unknown;
  } catch {
    return undefined;
  }
}

type ProviderOptions = Pick<OpenAiCompatibleOptions, "models" | "fetch" | "timeoutMs" | "now">;

/** Groq garantiza el esquema con su modo estricto. */
export function createGroqProvider(options: ProviderOptions & { apiKey: string }): LlmProvider {
  return new OpenAiCompatibleProvider({
    ...options,
    name: "groq",
    url: "https://api.groq.com/openai/v1/chat/completions",
    strictSchema: true,
  });
}

const CLOUDFLARE_ACCOUNT_ID = /^[0-9a-f]{32}$/;

/** Cloudflare no garantiza el esquema: decide la validación. */
export function createCloudflareProvider(
  options: ProviderOptions & { accountId: string; apiToken: string },
): LlmProvider {
  // El id va en la ruta: solo se admite su formato.
  if (!CLOUDFLARE_ACCOUNT_ID.test(options.accountId)) {
    throw new Error("CLOUDFLARE_ACCOUNT_ID no es un id de cuenta de Cloudflare");
  }
  const { accountId, apiToken, ...rest } = options;
  return new OpenAiCompatibleProvider({
    ...rest,
    name: "cloudflare",
    url: `https://api.cloudflare.com/client/v4/accounts/${accountId}/ai/v1/chat/completions`,
    apiKey: apiToken,
    strictSchema: false,
  });
}
