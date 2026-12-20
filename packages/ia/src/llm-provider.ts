import type { z } from "zod";

export interface PeticionLlm<T> {
  instrucciones: string;
  mensaje: string;
  /** Toda respuesta del LLM se valida con este esquema antes de devolverla. */
  esquema: z.ZodType<T>;
}

/** Contrato común de Gemini, Groq, Ollama y el proveedor falso de los tests. */
export interface LlmProvider {
  readonly nombre: string;
  generar<T>(peticion: PeticionLlm<T>): Promise<T>;
}
