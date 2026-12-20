import { describe, expect, it } from "vitest";
import { z } from "zod";
import { LlmFalso } from "./index.js";

const peticion = {
  instrucciones: "Responde en JSON",
  mensaje: "Título de la obra",
  esquema: z.object({ titulo: z.string() }),
};

describe("LlmFalso", () => {
  it("devuelve las respuestas preparadas en orden y guarda las peticiones", async () => {
    const llm = new LlmFalso([{ titulo: "Primera" }, { titulo: "Segunda" }]);

    expect(await llm.generar(peticion)).toEqual({ titulo: "Primera" });
    expect(await llm.generar(peticion)).toEqual({ titulo: "Segunda" });
    expect(llm.peticiones).toHaveLength(2);
  });

  it("rechaza una respuesta que no cumple el esquema", async () => {
    await expect(new LlmFalso([{ titulo: 5 }]).generar(peticion)).rejects.toThrow(z.ZodError);
  });

  it("falla si se queda sin respuestas", async () => {
    await expect(new LlmFalso([]).generar(peticion)).rejects.toThrow("no quedan respuestas");
  });
});
