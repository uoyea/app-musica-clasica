import {
  FakeLlmProvider,
  type LlmModels,
  type LlmRouterConfig,
  type ProviderLimits,
  type RoutedProvider,
  createCloudflareProvider,
  createGroqProvider,
} from "@music/ai";
import type { Env } from "../config/env.js";

/*
 * Modelos, límites y orden de specs/proveedores-ia.md. Los proveedores retiran modelos y cambian
 * sus límites gratuitos con pocas semanas de aviso: se cambian aquí.
 */

const GROQ_MODELS: LlmModels = {
  WRITE: "openai/gpt-oss-120b",
  LIGHT: "openai/gpt-oss-20b",
  VISION: "qwen/qwen3.8-27b",
};

const CLOUDFLARE_MODELS: LlmModels = {
  WRITE: "@cf/openai/gpt-oss-120b",
  LIGHT: "@cf/openai/gpt-oss-20b",
  VISION: "@cf/google/gemma-4-26b-a4b-it",
};

/** Plan gratuito de Groq, igual para los tres modelos. */
const GROQ_LIMITS: ProviderLimits = {
  type: "PER_MODEL",
  requestsPerMinute: 10,
  requestsPerDay: 100,
  tokensPerMinute: 8000,
  tokensPerDay: 200_000,
};

/** Plan gratuito de Cloudflare, con el precio de cada modelo en su página de precios. */
const CLOUDFLARE_LIMITS: ProviderLimits = {
  type: "DAILY_NEURONS",
  neuronsPerDay: 10_000,
  neuronsPerMillionTokens: {
    "@cf/openai/gpt-oss-120b": { input: 31_818, output: 68_182 },
    "@cf/openai/gpt-oss-20b": { input: 18_182, output: 27_273 },
    "@cf/google/gemma-4-26b-a4b-it": { input: 9091, output: 27_273 },
  },
};

/** El falso, sin límites que importen. Las pruebas que lo usen le preparan las respuestas. */
const FAKE_LIMITS: ProviderLimits = {
  type: "PER_MODEL",
  requestsPerMinute: 1_000_000,
  requestsPerDay: 1_000_000,
  tokensPerMinute: 1_000_000_000,
  tokensPerDay: 1_000_000_000,
};

type AiEnv = Pick<Env, "AI_FAKE"> &
  Partial<Pick<Env, "GROQ_API_KEY" | "CLOUDFLARE_ACCOUNT_ID" | "CLOUDFLARE_API_TOKEN">>;

/** Los proveedores que tienen clave, y en qué orden se prueban. */
export function aiRouterConfig(env: AiEnv): LlmRouterConfig {
  if (env.AI_FAKE) {
    return {
      providers: [{ provider: new FakeLlmProvider([]), limits: FAKE_LIMITS }],
      order: { INTERACTIVE: ["fake"], QUEUE: ["fake"] },
    };
  }

  const providers: RoutedProvider[] = [];
  if (env.CLOUDFLARE_ACCOUNT_ID !== undefined && env.CLOUDFLARE_API_TOKEN !== undefined) {
    providers.push({
      provider: createCloudflareProvider({
        accountId: env.CLOUDFLARE_ACCOUNT_ID,
        apiToken: env.CLOUDFLARE_API_TOKEN,
        models: CLOUDFLARE_MODELS,
      }),
      limits: CLOUDFLARE_LIMITS,
    });
  }
  if (env.GROQ_API_KEY !== undefined) {
    providers.push({
      provider: createGroqProvider({ apiKey: env.GROQ_API_KEY, models: GROQ_MODELS }),
      limits: GROQ_LIMITS,
    });
  }

  return {
    providers,
    // Quien espera, primero Cloudflare, que no limita los tokens por minuto. La cola, primero Groq.
    order: { INTERACTIVE: ["cloudflare", "groq"], QUEUE: ["groq", "cloudflare"] },
  };
}
