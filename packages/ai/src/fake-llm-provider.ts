import { LlmInvalidResponseError } from "./errors.js";
import {
  type LlmModels,
  type LlmProvider,
  type LlmRequest,
  type LlmResult,
  kindOf,
} from "./llm-provider.js";

export interface FakeLlmOptions {
  name?: string;
  models?: LlmModels;
  inputTokens?: number;
  outputTokens?: number;
}

export const FAKE_MODELS: LlmModels = {
  WRITE: "fake-write",
  LIGHT: "fake-light",
  VISION: "fake-vision",
};

/**
 * Proveedor para tests: devuelve en orden las respuestas preparadas y guarda las peticiones. Una
 * respuesta que es un `Error` se lanza tal cual.
 */
export class FakeLlmProvider implements LlmProvider {
  readonly name: string;
  readonly models: LlmModels;
  readonly requests: LlmRequest<unknown>[] = [];
  readonly #replies: unknown[];
  readonly #inputTokens: number;
  readonly #outputTokens: number;

  constructor(replies: unknown[], options: FakeLlmOptions = {}) {
    this.#replies = [...replies];
    this.name = options.name ?? "fake";
    this.models = options.models ?? FAKE_MODELS;
    this.#inputTokens = options.inputTokens ?? 100;
    this.#outputTokens = options.outputTokens ?? 50;
  }

  async generate<T>(request: LlmRequest<T>): Promise<LlmResult<T>> {
    this.requests.push(request);
    if (this.#replies.length === 0) {
      throw new Error("FakeLlmProvider: no quedan respuestas preparadas");
    }
    const reply = this.#replies.shift();
    if (reply instanceof Error) throw reply;

    const usage = {
      model: this.models[kindOf(request)],
      inputTokens: this.#inputTokens,
      outputTokens: this.#outputTokens,
    };
    const parsed = request.schema.safeParse(reply);
    if (!parsed.success) throw new LlmInvalidResponseError(usage);
    return { data: parsed.data, ...usage };
  }
}
