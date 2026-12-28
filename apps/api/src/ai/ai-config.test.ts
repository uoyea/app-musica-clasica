import { describe, expect, it } from "vitest";
import { aiRouterConfig } from "./ai-config.js";

const ACCOUNT = "0123456789abcdef0123456789abcdef";
const NO_KEYS = { AI_FAKE: false };
const BOTH = {
  AI_FAKE: false,
  GROQ_API_KEY: "gsk_x",
  CLOUDFLARE_ACCOUNT_ID: ACCOUNT,
  CLOUDFLARE_API_TOKEN: "token",
};
const names = (config: ReturnType<typeof aiRouterConfig>) =>
  config.providers.map((p) => p.provider.name);

describe("aiRouterConfig", () => {
  it("sin ninguna clave no hay proveedores: la IA queda desactivada", () => {
    expect(names(aiRouterConfig(NO_KEYS))).toEqual([]);
  });

  it("un proveedor sin clave no se usa", () => {
    expect(names(aiRouterConfig({ AI_FAKE: false, GROQ_API_KEY: "gsk_x" }))).toEqual(["groq"]);
    expect(
      names(
        aiRouterConfig({
          AI_FAKE: false,
          CLOUDFLARE_ACCOUNT_ID: ACCOUNT,
          CLOUDFLARE_API_TOKEN: "token",
        }),
      ),
    ).toEqual(["cloudflare"]);
  });

  it("si alguien espera, primero Cloudflare; los trabajos de la cola, primero Groq", () => {
    expect(aiRouterConfig(BOTH).order).toEqual({
      INTERACTIVE: ["cloudflare", "groq"],
      QUEUE: ["groq", "cloudflare"],
    });
  });

  it("usa los modelos de la spec", () => {
    const models = Object.fromEntries(
      aiRouterConfig(BOTH).providers.map((p) => [p.provider.name, p.provider.models]),
    );
    expect(models).toEqual({
      groq: {
        WRITE: "openai/gpt-oss-120b",
        LIGHT: "openai/gpt-oss-20b",
        VISION: "qwen/qwen3.8-27b",
      },
      cloudflare: {
        WRITE: "@cf/openai/gpt-oss-120b",
        LIGHT: "@cf/openai/gpt-oss-20b",
        VISION: "@cf/google/gemma-4-26b-a4b-it",
      },
    });
  });

  it("usa los límites gratuitos de la spec, con el precio en neuronas de cada modelo", () => {
    const limits = Object.fromEntries(
      aiRouterConfig(BOTH).providers.map((p) => [p.provider.name, p.limits]),
    );
    expect(limits).toEqual({
      groq: {
        type: "PER_MODEL",
        requestsPerMinute: 10,
        requestsPerDay: 100,
        tokensPerMinute: 8000,
        tokensPerDay: 200_000,
      },
      cloudflare: {
        type: "DAILY_NEURONS",
        neuronsPerDay: 10_000,
        neuronsPerMillionTokens: {
          "@cf/openai/gpt-oss-120b": { input: 31_818, output: 68_182 },
          "@cf/openai/gpt-oss-20b": { input: 18_182, output: 27_273 },
          "@cf/google/gemma-4-26b-a4b-it": { input: 9091, output: 27_273 },
        },
      },
    });
  });

  it("con AI_FAKE usa solo el proveedor falso, aunque haya claves", () => {
    const config = aiRouterConfig({ ...BOTH, AI_FAKE: true });
    expect(names(config)).toEqual(["fake"]);
    expect(config.order).toEqual({ INTERACTIVE: ["fake"], QUEUE: ["fake"] });
  });
});
