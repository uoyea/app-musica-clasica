import type { z } from "zod";

/** Tipos de trabajo. Cada uno tiene su modelo en cada proveedor. */
export const LLM_KINDS = ["WRITE", "LIGHT", "VISION"] as const;
export type LlmKind = (typeof LLM_KINDS)[number];

export const LLM_IMAGE_TYPES = ["image/jpeg", "image/png", "image/webp"] as const;
export type LlmImageType = (typeof LLM_IMAGE_TYPES)[number];

export interface LlmImage {
  mediaType: LlmImageType;
  /** Contenido en base64, sin el prefijo `data:`. */
  base64: string;
}

export interface LlmRequest<T> {
  kind: LlmKind;
  /** Instrucciones. Nunca llevan lo que escribe un usuario ni lo que viene de una fuente. */
  system: string;
  /** Datos: lo que escribe un usuario o viene de una fuente va siempre aquí. */
  prompt: string;
  /** Toda respuesta del LLM se valida con este esquema antes de devolverla. */
  schema: z.ZodType<T>;
  /** Máximo de tokens de la respuesta. */
  maxOutputTokens: number;
  images?: readonly LlmImage[];
}

export interface LlmUsage {
  model: string;
  inputTokens: number;
  outputTokens: number;
}

/** El dato validado, con el modelo y los tokens gastados para guardarlos con el contenido. */
export interface LlmResult<T> extends LlmUsage {
  data: T;
}

export type LlmModels = Readonly<Record<LlmKind, string>>;

/**
 * Contrato común de Groq, Cloudflare, Ollama y el proveedor falso de los tests. Hace una sola
 * petición: los reintentos, la cuota y el cambio de proveedor los hace `LlmRouter`. Solo lanza
 * `LlmQuotaError`, `LlmUnavailableError` o `LlmInvalidResponseError`.
 */
export interface LlmProvider {
  readonly name: string;
  readonly models: LlmModels;
  generate<T>(request: LlmRequest<T>): Promise<LlmResult<T>>;
}

/** Un trabajo con imágenes va siempre al modelo de `VISION`. */
export function kindOf(request: Pick<LlmRequest<unknown>, "kind" | "images">): LlmKind {
  return request.images?.length ? "VISION" : request.kind;
}
