import type { z } from "zod";

export interface LlmRequest<T> {
  system: string;
  prompt: string;
  /** Toda respuesta del LLM se valida con este esquema antes de devolverla. */
  schema: z.ZodType<T>;
}

/** Contrato común de Gemini, Groq, Ollama y el proveedor falso de los tests. */
export interface LlmProvider {
  readonly name: string;
  generate<T>(request: LlmRequest<T>): Promise<T>;
}
