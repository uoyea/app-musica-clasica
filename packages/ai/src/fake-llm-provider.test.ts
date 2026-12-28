import { describe, expect, it } from "vitest";
import { z } from "zod";
import { FakeLlmProvider, LlmInvalidResponseError, LlmUnavailableError } from "./index.js";

const request = {
  kind: "WRITE" as const,
  system: "Responde en JSON",
  prompt: "Título de la obra",
  schema: z.object({ title: z.string() }),
  maxOutputTokens: 100,
};

describe("FakeLlmProvider", () => {
  it("devuelve las respuestas preparadas en orden, con modelo y tokens, y guarda las peticiones", async () => {
    const llm = new FakeLlmProvider([{ title: "Primera" }, { title: "Segunda" }]);

    expect(await llm.generate(request)).toEqual({
      data: { title: "Primera" },
      model: "fake-write",
      inputTokens: 100,
      outputTokens: 50,
    });
    expect((await llm.generate(request)).data).toEqual({ title: "Segunda" });
    expect(llm.requests).toHaveLength(2);
  });

  it("usa el modelo del tipo de trabajo, y el de VISION si lleva imágenes", async () => {
    const llm = new FakeLlmProvider([{ title: "a" }, { title: "b" }], {
      name: "groq",
      models: { WRITE: "w", LIGHT: "l", VISION: "v" },
      inputTokens: 7,
      outputTokens: 3,
    });
    expect(llm.name).toBe("groq");
    expect((await llm.generate({ ...request, kind: "LIGHT" })).model).toBe("l");
    const image = { mediaType: "image/jpeg" as const, base64: "AAAA" };
    expect(await llm.generate({ ...request, images: [image] })).toMatchObject({
      model: "v",
      inputTokens: 7,
      outputTokens: 3,
    });
  });

  it("rechaza una respuesta que no cumple el esquema, con lo gastado", async () => {
    const llm = new FakeLlmProvider([{ title: 5 }]);
    const error = await llm.generate(request).catch((e: unknown) => e);
    expect(error).toBeInstanceOf(LlmInvalidResponseError);
    expect((error as LlmInvalidResponseError).usage).toEqual({
      model: "fake-write",
      inputTokens: 100,
      outputTokens: 50,
    });
  });

  it("lanza el error preparado", async () => {
    const llm = new FakeLlmProvider([new LlmUnavailableError("HTTP_ERROR", 503)]);
    await expect(llm.generate(request)).rejects.toThrow(LlmUnavailableError);
  });

  it("falla si se queda sin respuestas", async () => {
    await expect(new FakeLlmProvider([]).generate(request)).rejects.toThrow("no quedan respuestas");
  });
});
