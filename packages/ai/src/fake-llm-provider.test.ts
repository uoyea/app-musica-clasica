import { describe, expect, it } from "vitest";
import { z } from "zod";
import { FakeLlmProvider } from "./index.js";

const request = {
  system: "Responde en JSON",
  prompt: "Título de la obra",
  schema: z.object({ title: z.string() }),
};

describe("FakeLlmProvider", () => {
  it("devuelve las respuestas preparadas en orden y guarda las peticiones", async () => {
    const llm = new FakeLlmProvider([{ title: "Primera" }, { title: "Segunda" }]);

    expect(await llm.generate(request)).toEqual({ title: "Primera" });
    expect(await llm.generate(request)).toEqual({ title: "Segunda" });
    expect(llm.requests).toHaveLength(2);
  });

  it("rechaza una respuesta que no cumple el esquema", async () => {
    const llm = new FakeLlmProvider([{ title: 5 }]);
    await expect(llm.generate(request)).rejects.toThrow(z.ZodError);
  });

  it("falla si se queda sin respuestas", async () => {
    await expect(new FakeLlmProvider([]).generate(request)).rejects.toThrow("no quedan respuestas");
  });
});
