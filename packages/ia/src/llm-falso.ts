import type { LlmProvider, PeticionLlm } from "./llm-provider.js";

/** Proveedor para tests: devuelve respuestas fijas en orden y guarda las peticiones recibidas. */
export class LlmFalso implements LlmProvider {
  readonly nombre = "falso";
  readonly peticiones: PeticionLlm<unknown>[] = [];
  readonly #respuestas: unknown[];

  constructor(respuestas: unknown[]) {
    this.#respuestas = [...respuestas];
  }

  async generar<T>(peticion: PeticionLlm<T>): Promise<T> {
    this.peticiones.push(peticion);
    if (this.#respuestas.length === 0) {
      throw new Error("LlmFalso: no quedan respuestas preparadas");
    }
    return peticion.esquema.parse(this.#respuestas.shift());
  }
}
