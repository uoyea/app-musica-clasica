import {
  type CreatedGeneratorToken,
  CreatedGeneratorTokenSchema,
  type GeneratorTokenStatus,
  GeneratorTokenStatusSchema,
} from "@music/schemas";
import { apiFetch } from "./session";

/** El token del generador local en el panel (F-22). Solo para el SuperAdmin. */

const PATH = "/api/admin/generator-token";

export async function getGeneratorToken(): Promise<GeneratorTokenStatus> {
  return GeneratorTokenStatusSchema.parse(await (await apiFetch(PATH)).json());
}

/** Crea uno y anula el anterior. La respuesta es la única vez que se ve el token. */
export async function createGeneratorToken(): Promise<CreatedGeneratorToken> {
  return CreatedGeneratorTokenSchema.parse(await (await apiFetch(PATH, { method: "POST" })).json());
}

export async function revokeGeneratorToken(): Promise<void> {
  await apiFetch(PATH, { method: "DELETE" });
}
