import type { LlmProvider, LlmRequest } from "./llm-provider.js";

/** Proveedor para tests: devuelve respuestas fijas en orden y guarda las peticiones recibidas. */
export class FakeLlmProvider implements LlmProvider {
  readonly name = "fake";
  readonly requests: LlmRequest<unknown>[] = [];
  readonly #responses: unknown[];

  constructor(responses: unknown[]) {
    this.#responses = [...responses];
  }

  async generate<T>(request: LlmRequest<T>): Promise<T> {
    this.requests.push(request);
    if (this.#responses.length === 0) {
      throw new Error("FakeLlmProvider: no quedan respuestas preparadas");
    }
    return request.schema.parse(this.#responses.shift());
  }
}
