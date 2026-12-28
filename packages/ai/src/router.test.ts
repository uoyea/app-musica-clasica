import { type Mock, beforeEach, describe, expect, it, vi } from "vitest";
import { z } from "zod";
import {
  FakeLlmProvider,
  LlmInvalidResponseError,
  LlmQuotaError,
  LlmRequestTooLargeError,
  LlmRouter,
  LlmUnavailableError,
  MemoryUsageStore,
  type ProviderLimits,
  type UsageEntry,
  estimateTokens,
} from "./index.js";

const SECOND = 1000;
const MINUTE = 60 * SECOND;
const HOUR = 60 * MINUTE;
const START = new Date("2026-12-28T10:00:00Z");

const CLOUDFLARE_MODELS = { WRITE: "cf-w", LIGHT: "cf-l", VISION: "cf-v" };
const GROQ_MODELS = { WRITE: "groq-w", LIGHT: "groq-l", VISION: "groq-v" };

const GROQ_LIMITS: ProviderLimits = {
  type: "PER_MODEL",
  requestsPerMinute: 10,
  requestsPerDay: 100,
  tokensPerMinute: 8000,
  tokensPerDay: 200_000,
};
const CLOUDFLARE_LIMITS: ProviderLimits = {
  type: "DAILY_NEURONS",
  neuronsPerDay: 10_000,
  neuronsPerMillionTokens: {
    "cf-w": { input: 31_818, output: 68_182 },
    "cf-l": { input: 18_182, output: 27_273 },
    "cf-v": { input: 9091, output: 27_273 },
  },
};

const PROMPT = "Mis notas privadas sobre la Quinta";
const schema = z.object({ title: z.string() });
const request = {
  kind: "WRITE" as const,
  system: "Devuelve el título",
  prompt: PROMPT,
  schema,
  maxOutputTokens: 500,
};
const ok = { title: "Quinta" };

describe("LlmRouter", () => {
  let now: Date;
  let sleeps: number[];
  let store: MemoryUsageStore;
  let logger: { warn: Mock<(message: string) => void>; error: Mock<(message: string) => void> };

  const cloudflare = (replies: unknown[]) =>
    new FakeLlmProvider(replies, { name: "cloudflare", models: CLOUDFLARE_MODELS });
  const groq = (replies: unknown[]) =>
    new FakeLlmProvider(replies, { name: "groq", models: GROQ_MODELS });

  function router(providers: { cloudflare?: FakeLlmProvider; groq?: FakeLlmProvider }) {
    return new LlmRouter({
      providers: [
        ...(providers.cloudflare
          ? [{ provider: providers.cloudflare, limits: CLOUDFLARE_LIMITS }]
          : []),
        ...(providers.groq ? [{ provider: providers.groq, limits: GROQ_LIMITS }] : []),
      ],
      order: { INTERACTIVE: ["cloudflare", "groq"], QUEUE: ["groq", "cloudflare"] },
      store,
      clock: {
        now: () => now,
        sleep: async (ms) => {
          sleeps.push(ms);
          now = new Date(now.getTime() + ms);
        },
      },
      logger,
    });
  }

  /** Gasto previo en la base de datos, hace `ago` milisegundos. */
  async function spent(
    entry: Partial<UsageEntry> & Pick<UsageEntry, "provider" | "model">,
    ago: number,
  ) {
    await store.record({
      kind: "WRITE",
      inputTokens: 0,
      outputTokens: 0,
      success: true,
      ...entry,
      createdAt: new Date(now.getTime() - ago),
    });
  }

  beforeEach(() => {
    now = START;
    sleeps = [];
    store = new MemoryUsageStore();
    logger = {
      warn: vi.fn<(message: string) => void>(),
      error: vi.fn<(message: string) => void>(),
    };
  });

  describe("respuestas", () => {
    it("devuelve la respuesta con su proveedor, modelo y tokens, y guarda el gasto", async () => {
      const result = await router({ cloudflare: cloudflare([ok]), groq: groq([]) }).generate(
        request,
        { priority: "INTERACTIVE" },
      );

      expect(result).toEqual({
        data: ok,
        provider: "cloudflare",
        model: "cf-w",
        inputTokens: 100,
        outputTokens: 50,
      });
      expect(store.entries).toEqual([
        {
          provider: "cloudflare",
          model: "cf-w",
          kind: "WRITE",
          inputTokens: 100,
          outputTokens: 50,
          success: true,
          createdAt: START,
        },
      ]);
    });

    it("tras una respuesta no válida, devuelve la siguiente si es válida", async () => {
      const cf = cloudflare([{ title: 5 }, ok]);
      const result = await router({ cloudflare: cf }).generate(request, {
        priority: "INTERACTIVE",
      });

      expect(result.data).toEqual(ok);
      expect(cf.requests).toHaveLength(2);
      expect(store.entries.map((e) => e.success)).toEqual([false, true]);
    });

    it("tras tres respuestas no válidas falla y no hace una cuarta petición", async () => {
      const cf = cloudflare([{ title: 1 }, { title: 2 }, { title: 3 }, ok]);
      const gq = groq([ok]);

      await expect(
        router({ cloudflare: cf, groq: gq }).generate(request, { priority: "INTERACTIVE" }),
      ).rejects.toThrow(LlmInvalidResponseError);
      expect(cf.requests.length + gq.requests.length).toBe(3);
      expect(store.entries).toHaveLength(3);
    });

    it("un trabajo con una imagen va al modelo de VISION", async () => {
      const result = await router({ cloudflare: cloudflare([ok]) }).generate(
        { ...request, images: [{ mediaType: "image/png", base64: "AAAA" }] },
        { priority: "INTERACTIVE" },
      );
      expect(result.model).toBe("cf-v");
      expect(store.entries[0]?.kind).toBe("VISION");
    });
  });

  describe("orden de los proveedores", () => {
    it("cuando alguien espera, prueba primero Cloudflare", async () => {
      const result = await router({ cloudflare: cloudflare([ok]), groq: groq([]) }).generate(
        request,
        { priority: "INTERACTIVE" },
      );
      expect(result.provider).toBe("cloudflare");
    });

    it("un trabajo de la cola con cuota en los dos va a Groq", async () => {
      const result = await router({ cloudflare: cloudflare([]), groq: groq([ok]) }).generate(
        request,
        { priority: "QUEUE" },
      );
      expect(result.provider).toBe("groq");
    });

    it("con solo la clave de Groq, lo hace Groq", async () => {
      const result = await router({ groq: groq([ok]) }).generate(request, {
        priority: "INTERACTIVE",
      });
      expect(result.provider).toBe("groq");
    });

    it("sin ningún proveedor, falla como no disponible", async () => {
      await expect(router({}).generate(request, { priority: "INTERACTIVE" })).rejects.toMatchObject(
        { name: "LlmUnavailableError", reason: "NOT_CONFIGURED" },
      );
    });

    it("si un proveedor está caído, lo hace el otro y se avisa en los logs", async () => {
      const result = await router({
        cloudflare: cloudflare([new LlmUnavailableError("HTTP_ERROR", 503)]),
        groq: groq([ok]),
      }).generate(request, { priority: "INTERACTIVE" });

      expect(result.provider).toBe("groq");
      expect(logger.warn).toHaveBeenCalledWith(expect.stringContaining("cloudflare"));
    });

    it("si un modelo ya no existe, lo guarda como error y lo hace el otro", async () => {
      const result = await router({
        cloudflare: cloudflare([new LlmUnavailableError("MODEL_NOT_FOUND", 404)]),
        groq: groq([ok]),
      }).generate(request, { priority: "INTERACTIVE" });

      expect(result.provider).toBe("groq");
      expect(logger.error).toHaveBeenCalledWith(
        expect.stringMatching(/cloudflare.*cf-w|cf-w.*cloudflare/),
      );
    });

    it("si están caídos los dos, falla como no disponible", async () => {
      await expect(
        router({
          cloudflare: cloudflare([new LlmUnavailableError("TIMEOUT")]),
          groq: groq([new LlmUnavailableError("NETWORK")]),
        }).generate(request, { priority: "INTERACTIVE" }),
      ).rejects.toThrow(LlmUnavailableError);
    });

    it("los logs no llevan el texto enviado", async () => {
      await router({
        cloudflare: cloudflare([new LlmUnavailableError("MODEL_NOT_FOUND", 404)]),
        groq: groq([{ title: 5 }, ok]),
      }).generate(request, { priority: "INTERACTIVE" });

      const logged = JSON.stringify([...logger.warn.mock.calls, ...logger.error.mock.calls]);
      expect(logged).not.toContain(PROMPT);
      expect(logged).not.toContain("Devuelve el título");
    });
  });

  describe("cuota", () => {
    it("una petición de más de 8.000 tokens falla sin llamar a nadie", async () => {
      const cf = cloudflare([ok]);
      const big = { ...request, prompt: "x".repeat(24_000) };
      expect(estimateTokens(big)).toBeGreaterThan(8000);

      await expect(
        router({ cloudflare: cf }).generate(big, { priority: "INTERACTIVE" }),
      ).rejects.toThrow(LlmRequestTooLargeError);
      expect(cf.requests).toHaveLength(0);
      expect(store.entries).toHaveLength(0);
    });

    it("con la cuota diaria de Cloudflare agotada, lo hace Groq", async () => {
      // 400.000 tokens de entrada de cf-w son 12.727 neuronas, más de las 10.000 del día.
      await spent({ provider: "cloudflare", model: "cf-w", inputTokens: 400_000 }, HOUR);
      const cf = cloudflare([ok]);

      const result = await router({ cloudflare: cf, groq: groq([ok]) }).generate(request, {
        priority: "INTERACTIVE",
      });
      expect(result.provider).toBe("groq");
      expect(cf.requests).toHaveLength(0);
    });

    it("tampoco usa Cloudflare si lo que queda no da para la petición", async () => {
      // 200.000 tokens de entrada son 6.364 neuronas; 50.000 de salida, 3.409: quedan 227.
      await spent(
        { provider: "cloudflare", model: "cf-w", inputTokens: 200_000, outputTokens: 50_000 },
        HOUR,
      );
      const result = await router({ cloudflare: cloudflare([ok]), groq: groq([ok]) }).generate(
        { ...request, maxOutputTokens: 4000 },
        { priority: "INTERACTIVE" },
      );
      expect(result.provider).toBe("groq");
    });

    it("las neuronas de Cloudflare se cuentan entre todos sus modelos", async () => {
      // 300.000 tokens de cf-l son 5.455 neuronas y 150.000 de cf-w, 4.773: 10.228.
      await spent({ provider: "cloudflare", model: "cf-l", inputTokens: 300_000 }, HOUR);
      await spent({ provider: "cloudflare", model: "cf-w", inputTokens: 150_000 }, HOUR);

      const result = await router({ cloudflare: cloudflare([ok]), groq: groq([ok]) }).generate(
        request,
        { priority: "INTERACTIVE" },
      );
      expect(result.provider).toBe("groq");
    });

    it("las neuronas de Cloudflare se renuevan a las 00:00 UTC", async () => {
      now = new Date("2026-12-29T00:30:00Z");
      await spent(
        { provider: "cloudflare", model: "cf-w", inputTokens: 300_000, outputTokens: 100_000 },
        HOUR,
      );

      const result = await router({ cloudflare: cloudflare([ok]) }).generate(request, {
        priority: "INTERACTIVE",
      });
      expect(result.provider).toBe("cloudflare");
    });

    it("con la cuota diaria de los dos agotada, no llama a ninguno y dice cuándo reintentar", async () => {
      await spent({ provider: "cloudflare", model: "cf-w", inputTokens: 400_000 }, HOUR);
      for (let i = 0; i < 100; i++) {
        await spent({ provider: "groq", model: "groq-w", inputTokens: 10 }, 2 * HOUR - i);
      }
      const cf = cloudflare([ok]);
      const gq = groq([ok]);

      const error = await router({ cloudflare: cf, groq: gq })
        .generate(request, { priority: "INTERACTIVE" })
        .catch((e: unknown) => e);

      expect(error).toBeInstanceOf(LlmQuotaError);
      expect(cf.requests.length + gq.requests.length).toBe(0);
      // Cloudflare se renueva a medianoche (UTC), antes de que Groq libere la primera de las 100.
      expect((error as LlmQuotaError).retryAt).toEqual(new Date("2026-12-29T00:00:00Z"));
    });

    it("Groq libera su cuota diaria 24 horas después de cada petición", async () => {
      for (let i = 0; i < 100; i++) {
        await spent({ provider: "groq", model: "groq-w" }, 2 * HOUR - i);
      }
      const error = await router({ groq: groq([]) })
        .generate(request, { priority: "QUEUE" })
        .catch((e: unknown) => e);
      expect((error as LlmQuotaError).retryAt).toEqual(new Date(START.getTime() + 22 * HOUR));
    });

    it("con los tokens del día de Groq agotados en ese modelo, no lo usa", async () => {
      await spent({ provider: "groq", model: "groq-w", inputTokens: 199_900 }, 3 * HOUR);
      await expect(
        router({ groq: groq([ok]) }).generate(request, { priority: "QUEUE" }),
      ).rejects.toThrow(LlmQuotaError);
    });

    it("el gasto de otro modelo de Groq no cuenta", async () => {
      for (let i = 0; i < 100; i++) {
        await spent({ provider: "groq", model: "groq-l" }, HOUR);
      }
      const result = await router({ groq: groq([ok]) }).generate(request, { priority: "QUEUE" });
      expect(result.model).toBe("groq-w");
    });

    it("con el límite de peticiones por minuto alcanzado, espera y la hace después", async () => {
      for (let i = 0; i < 10; i++) {
        await spent({ provider: "groq", model: "groq-w" }, 50 * SECOND - i);
      }
      const gq = groq([ok]);

      const result = await router({ groq: gq }).generate(request, { priority: "QUEUE" });

      expect(result.provider).toBe("groq");
      expect(sleeps.length).toBeGreaterThan(0);
      expect(now.getTime() - START.getTime()).toBeGreaterThanOrEqual(10 * SECOND);
      expect(now.getTime() - START.getTime()).toBeLessThanOrEqual(11 * SECOND);
    });

    it("con los tokens por minuto casi gastados, espera", async () => {
      await spent({ provider: "groq", model: "groq-w", inputTokens: 7500 }, 30 * SECOND);

      await router({ groq: groq([ok]) }).generate(request, { priority: "QUEUE" });
      expect(now.getTime() - START.getTime()).toBeGreaterThanOrEqual(30 * SECOND);
    });

    it("tras un 429 con tiempo de espera, no vuelve a llamar a ese proveedor antes", async () => {
      const gq = groq([new LlmQuotaError(new Date(START.getTime() + 5 * MINUTE)), ok]);
      const cf = cloudflare([ok, ok]);
      const llm = router({ cloudflare: cf, groq: gq });

      expect((await llm.generate(request, { priority: "QUEUE" })).provider).toBe("cloudflare");
      now = new Date(START.getTime() + 4 * MINUTE);
      expect((await llm.generate(request, { priority: "QUEUE" })).provider).toBe("cloudflare");
      expect(gq.requests).toHaveLength(1);

      now = new Date(START.getTime() + 5 * MINUTE);
      expect((await llm.generate(request, { priority: "QUEUE" })).provider).toBe("groq");
    });

    it("si uno no tiene cuota y el otro está caído, falla como sin cuota para ir a la cola", async () => {
      await spent({ provider: "cloudflare", model: "cf-w", inputTokens: 400_000 }, HOUR);
      await expect(
        router({
          cloudflare: cloudflare([]),
          groq: groq([new LlmUnavailableError("HTTP_ERROR", 500)]),
        }).generate(request, { priority: "INTERACTIVE" }),
      ).rejects.toThrow(LlmQuotaError);
    });
  });

  it("no arranca si a Cloudflare le falta el precio de un modelo", () => {
    expect(
      () =>
        new LlmRouter({
          providers: [
            {
              provider: cloudflare([]),
              limits: { ...CLOUDFLARE_LIMITS, neuronsPerMillionTokens: {} },
            },
          ],
          order: { INTERACTIVE: ["cloudflare"], QUEUE: ["cloudflare"] },
          store,
        }),
    ).toThrow("cf-w");
  });
});
