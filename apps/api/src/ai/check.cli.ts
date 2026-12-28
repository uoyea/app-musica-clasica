import { Logger } from "@nestjs/common";
import { type LlmKind, LlmInvalidResponseError } from "@music/ai";
import { z } from "zod";
import { loadRootEnv } from "../catalog/cli.js";
import { validateEnv } from "../config/env.js";
import { aiRouterConfig } from "./ai-config.js";

const logger = new Logger("IA");

/** Una pregunta fija y pequeña: no lleva datos de nadie. */
const CHECK = {
  system: "Responde solo con un objeto JSON que cumpla el esquema.",
  prompt: "¿Quién compuso la Quinta sinfonía en do menor, op. 67, y en qué año se estrenó?",
  schema: z.object({ composer: z.string(), year: z.number().int() }),
  maxOutputTokens: 1000,
};
const KINDS: LlmKind[] = ["WRITE", "LIGHT"];

/**
 * pnpm ai:check: manda la pregunta a cada proveedor con clave, con los modelos de redactar y de
 * trabajos sencillos, y dice si responde con el JSON pedido y cuánto tarda (specs/proveedores-ia.md,
 * «Dependencias nuevas»). Gasta un poco de cuota real: no se usa en los tests.
 */
async function main(): Promise<void> {
  loadRootEnv();
  const env = validateEnv(process.env);
  const { providers } = aiRouterConfig({ ...env, AI_FAKE: false });
  if (providers.length === 0) {
    throw new Error("No hay ninguna clave de IA en .env: GROQ_API_KEY o CLOUDFLARE_*.");
  }

  let failures = 0;
  for (const { provider } of providers) {
    for (const kind of KINDS) {
      const label = `${provider.name} ${provider.models[kind]}`;
      const start = performance.now();
      try {
        const result = await provider.generate({ ...CHECK, kind });
        const seconds = ((performance.now() - start) / 1000).toFixed(1);
        logger.log(
          `${label}: bien en ${seconds} s, ${result.inputTokens} + ${result.outputTokens} tokens. ` +
            `Responde: ${result.data.composer}, ${result.data.year}`,
        );
      } catch (error) {
        failures++;
        const detail =
          error instanceof LlmInvalidResponseError
            ? `no cumple el esquema (${error.usage.inputTokens} + ${error.usage.outputTokens} tokens)`
            : error instanceof Error
              ? error.message
              : String(error);
        logger.error(`${label}: ${detail}`);
      }
    }
  }
  if (failures > 0) throw new Error(`${failures} comprobaciones fallidas.`);
}

main().catch((error: unknown) => {
  logger.error(error instanceof Error ? error.message : String(error));
  process.exitCode = 1;
});
