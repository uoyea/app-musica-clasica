import { ConfigService } from "@nestjs/config";
import { FakeLlmProvider, LlmUnavailableError } from "@music/ai";
import request from "supertest";
import { afterAll, beforeAll, beforeEach, describe, expect, it } from "vitest";
import { z } from "zod";
import { AiUsageService } from "../src/ai/ai-usage.service.js";
import { AiService } from "../src/ai/ai.service.js";
import { LogWriterService } from "../src/logs/log-writer.service.js";
import { type TestApi, startTestApi } from "./support/test-api.ts";

const HOUR = 60 * 60 * 1000;
const DAY = 24 * HOUR;
const PROMPT = "Notas del diario de ana@example.test";
const generation = {
  kind: "WRITE" as const,
  system: "Devuelve el título",
  prompt: PROMPT,
  schema: z.object({ title: z.string() }),
  maxOutputTokens: 200,
};
const GROQ_LIMITS = {
  type: "PER_MODEL" as const,
  requestsPerMinute: 10,
  requestsPerDay: 100,
  tokensPerMinute: 8000,
  tokensPerDay: 200_000,
};

describe("IA", () => {
  let api: TestApi;

  beforeAll(async () => {
    api = await startTestApi();
  });
  afterAll(() => api?.close());
  beforeEach(async () => {
    await api.prisma.aiUsage.deleteMany();
  });

  describe("sin ninguna clave", () => {
    it("la app arranca y funciona", async () => {
      await request(api.app.getHttpServer()).get("/health").expect(200);
    });

    it("los trabajos de IA fallan como no disponible", async () => {
      // Antes de pedir nada: si se colara una clave del .env, este test llamaría a una IA real.
      const config = api.app.get(ConfigService);
      for (const name of ["GROQ_API_KEY", "CLOUDFLARE_ACCOUNT_ID", "CLOUDFLARE_API_TOKEN"]) {
        expect(config.get(name)).toBeUndefined();
      }
      await expect(
        api.app.get(AiService).generate(generation, { priority: "INTERACTIVE" }),
      ).rejects.toMatchObject({ name: "LlmUnavailableError", reason: "NOT_CONFIGURED" });
    });
  });

  describe("con proveedores", () => {
    const service = (providers: FakeLlmProvider[]) =>
      new AiService(
        {
          providers: providers.map((provider) => ({ provider, limits: GROQ_LIMITS })),
          order: { INTERACTIVE: providers.map((p) => p.name), QUEUE: providers.map((p) => p.name) },
        },
        api.app.get(AiUsageService),
      );

    it("guarda el gasto en ai_usage, sin quién lo pide", async () => {
      const groq = new FakeLlmProvider([{ title: 5 }, { title: "Quinta" }], { name: "groq" });

      const result = await service([groq]).generate(generation, { priority: "QUEUE" });

      expect(result).toMatchObject({ data: { title: "Quinta" }, provider: "groq" });
      const rows = await api.prisma.aiUsage.findMany({
        omit: { id: true, createdAt: true },
        orderBy: { createdAt: "asc" },
      });
      expect(rows).toEqual([
        {
          provider: "groq",
          model: "fake-write",
          kind: "WRITE",
          inputTokens: 100,
          outputTokens: 50,
          success: false,
        },
        {
          provider: "groq",
          model: "fake-write",
          kind: "WRITE",
          inputTokens: 100,
          outputTokens: 50,
          success: true,
        },
      ]);
    });

    it("cuenta la cuota con lo guardado en la base de datos", async () => {
      for (let i = 0; i < 100; i++) {
        await api.app.get(AiUsageService).record({
          provider: "groq",
          model: "fake-write",
          kind: "WRITE",
          inputTokens: 1,
          outputTokens: 1,
          success: true,
          createdAt: new Date(Date.now() - HOUR),
        });
      }
      const groq = new FakeLlmProvider([{ title: "Quinta" }], { name: "groq" });

      await expect(
        service([groq]).generate(generation, { priority: "QUEUE" }),
      ).rejects.toMatchObject({ name: "LlmQuotaError" });
      expect(groq.requests).toHaveLength(0);
    });

    it("un modelo que ya no existe queda como error en los logs técnicos, sin el texto enviado", async () => {
      const gone = new FakeLlmProvider([new LlmUnavailableError("MODEL_NOT_FOUND", 404)], {
        name: "cloudflare",
        models: { WRITE: "modelo-retirado", LIGHT: "l", VISION: "v" },
      });
      const groq = new FakeLlmProvider([{ title: "Quinta" }], { name: "groq" });

      await service([gone, groq]).generate(generation, { priority: "INTERACTIVE" });
      await api.app.get(LogWriterService).flush();

      const logs = await api.prisma.appLog.findMany({ where: { context: "AiService" } });
      expect(logs).toContainEqual(
        expect.objectContaining({
          level: "ERROR",
          message: expect.stringContaining("modelo-retirado") as unknown,
        }),
      );
      expect(JSON.stringify(logs)).not.toContain(PROMPT);
    });
  });

  describe("ai_usage", () => {
    const entry = (provider: string, createdAt: Date) => ({
      provider,
      model: "m",
      kind: "LIGHT" as const,
      inputTokens: 3,
      outputTokens: 4,
      success: true,
      createdAt,
    });

    it("devuelve el gasto de un proveedor desde una fecha", async () => {
      const usage = api.app.get(AiUsageService);
      const since = new Date("2026-12-28T00:00:00Z");
      await usage.record(entry("groq", new Date("2026-12-28T10:00:00Z")));
      await usage.record(entry("groq", new Date("2026-12-27T23:59:59Z")));
      await usage.record(entry("cloudflare", new Date("2026-12-28T11:00:00Z")));

      expect(await usage.entriesSince("groq", since)).toEqual([
        {
          model: "m",
          inputTokens: 3,
          outputTokens: 4,
          createdAt: new Date("2026-12-28T10:00:00Z"),
        },
      ]);
    });

    it("borra el gasto de más de 90 días", async () => {
      const usage = api.app.get(AiUsageService);
      const now = new Date("2026-12-28T12:00:00Z");
      await usage.record(entry("groq", new Date(now.getTime() - 91 * DAY)));
      await usage.record(entry("groq", new Date(now.getTime() - 89 * DAY)));

      expect(await usage.purgeExpired(now)).toBe(1);
      expect(await api.prisma.aiUsage.count()).toBe(1);
    });
  });
});
