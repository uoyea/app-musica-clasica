import type { LlmUsage } from "./llm-provider.js";

/*
 * Los mensajes de estos errores acaban en los logs: nunca llevan la clave, el texto enviado ni la
 * respuesta del proveedor.
 */

/** Sin cuota. Se puede volver a intentar a partir de `retryAt`. */
export class LlmQuotaError extends Error {
  override readonly name = "LlmQuotaError";

  constructor(readonly retryAt: Date) {
    super(`Sin cuota de IA hasta ${retryAt.toISOString()}`);
  }
}

export type LlmUnavailableReason =
  /** No hay ningún proveedor configurado. */
  | "NOT_CONFIGURED"
  /** El proveedor ya no tiene el modelo. */
  | "MODEL_NOT_FOUND"
  | "TIMEOUT"
  | "NETWORK"
  | "HTTP_ERROR"
  /** Ha respondido algo que no es una respuesta de chat. */
  | "BAD_RESPONSE";

export class LlmUnavailableError extends Error {
  override readonly name = "LlmUnavailableError";

  constructor(
    readonly reason: LlmUnavailableReason,
    readonly status?: number,
  ) {
    super(`IA no disponible: ${reason}${status === undefined ? "" : ` (HTTP ${status})`}`);
  }
}

/** La respuesta no es JSON o no cumple el esquema. Lleva lo gastado, que cuenta en la cuota. */
export class LlmInvalidResponseError extends Error {
  override readonly name = "LlmInvalidResponseError";

  constructor(readonly usage: LlmUsage) {
    super(`Respuesta de IA no válida (${usage.model})`);
  }
}

/** La petición se pasaría del máximo por petición. Es un fallo de quien la prepara: no se envía. */
export class LlmRequestTooLargeError extends Error {
  override readonly name = "LlmRequestTooLargeError";

  constructor(
    readonly estimatedTokens: number,
    readonly maxTokens: number,
  ) {
    super(`La petición de IA tendría unos ${estimatedTokens} tokens y el máximo es ${maxTokens}`);
  }
}
