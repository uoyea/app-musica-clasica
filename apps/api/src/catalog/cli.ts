import { existsSync } from "node:fs";
import { readFile } from "node:fs/promises";
import { join } from "node:path";
import { Logger } from "@nestjs/common";
import { z } from "zod";
import { findRepoRoot } from "./catalog-files.js";
import { CatalogNetworkEnvSchema } from "./catalog.schemas.js";

/** Ayudas comunes de los comandos catalog:*. */

export const logger = new Logger("Catálogo");

/** Carga el .env de la raíz sin pisar las variables que ya existen (como prisma.config.ts). */
export function loadRootEnv(root: string = findRepoRoot()): void {
  const path = join(root, ".env");
  if (existsSync(path)) process.loadEnvFile(path);
}

/** Los comandos que consultan Wikidata y Commons no arrancan sin EXTERNAL_API_CONTACT (spec, «Fuentes»). */
export function networkContact(env: NodeJS.ProcessEnv = process.env): string {
  const result = CatalogNetworkEnvSchema.safeParse(env);
  if (!result.success) {
    throw new Error(
      `Falta EXTERNAL_API_CONTACT en .env, o no es válida: ${z.prettifyError(result.error)}\n` +
        "Pon una dirección https o un correo de contacto, como pide Wikimedia.",
    );
  }
  return result.data.EXTERNAL_API_CONTACT;
}

/** Lee y valida un archivo JSON del catálogo. Si no existe, devuelve `missing`. */
export async function readJsonFile<T>(path: string, schema: z.ZodType<T>, missing: T): Promise<T> {
  if (!existsSync(path)) return missing;
  const parsed = schema.safeParse(JSON.parse(await readFile(path, "utf8")));
  if (!parsed.success) {
    throw new Error(`${path} no es válido:\n${z.prettifyError(parsed.error)}`);
  }
  return parsed.data;
}

/** Ejecuta un comando y termina con código 1 si falla, con un mensaje sin trazas. */
export function runCommand(main: () => Promise<void>): void {
  main().catch((error: unknown) => {
    logger.error(error instanceof Error ? error.message : String(error));
    process.exitCode = 1;
  });
}
