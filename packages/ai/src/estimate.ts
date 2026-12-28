import { z } from "zod";
import type { LlmRequest } from "./llm-provider.js";

/**
 * Estimación prudente sin tokenizador: en castellano un token son unos 3,5-4 caracteres, así que
 * contar 3 sobrestima un poco y deja la petición por debajo de los límites. Lo que se guarda en
 * `ai_usage` es lo que dice el proveedor que se ha gastado.
 */
export const CHARS_PER_TOKEN = 3;
/**
 * Lo que añade el proveedor por su cuenta (formato del chat y esquema): con `pnpm ai:check`, Groq
 * contó 227 tokens donde el texto daba unos 90.
 */
export const REQUEST_OVERHEAD_TOKENS = 250;
/** Lo que cuenta Groq por imagen. */
export const IMAGE_TOKENS = 2048;

/** El JSON Schema que se pide al proveedor: todos los campos obligatorios y ninguno más. */
export function responseJsonSchema(schema: z.ZodType): Record<string, unknown> {
  const jsonSchema: Record<string, unknown> = z.toJSONSchema(schema, { io: "output" });
  delete jsonSchema.$schema;
  return jsonSchema;
}

type Estimable = Pick<LlmRequest<unknown>, "system" | "prompt" | "schema" | "images">;

export function estimateInputTokens(request: Estimable): number {
  const chars =
    request.system.length +
    request.prompt.length +
    JSON.stringify(responseJsonSchema(request.schema)).length;
  return (
    REQUEST_OVERHEAD_TOKENS +
    Math.ceil(chars / CHARS_PER_TOKEN) +
    (request.images?.length ?? 0) * IMAGE_TOKENS
  );
}

/** La petición con su respuesta más larga posible. */
export function estimateTokens(
  request: Estimable & Pick<LlmRequest<unknown>, "maxOutputTokens">,
): number {
  return estimateInputTokens(request) + request.maxOutputTokens;
}
