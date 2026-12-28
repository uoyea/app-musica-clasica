import { describe, expect, it } from "vitest";
import { z } from "zod";
import { IMAGE_TOKENS, estimateInputTokens, estimateTokens, responseJsonSchema } from "./index.js";

const schema = z.object({ title: z.string() });
const request = {
  kind: "LIGHT" as const,
  system: "a".repeat(30),
  prompt: "b".repeat(60),
  schema,
  maxOutputTokens: 500,
};
const schemaChars = JSON.stringify(responseJsonSchema(schema)).length;

describe("responseJsonSchema", () => {
  it("pide todos los campos y ninguno más, como exige el modo estricto de Groq", () => {
    expect(responseJsonSchema(z.object({ a: z.string(), b: z.number().nullable() }))).toEqual({
      type: "object",
      properties: {
        a: { type: "string" },
        b: { type: ["number", "null"] },
      },
      required: ["a", "b"],
      additionalProperties: false,
    });
  });
});

describe("estimateTokens", () => {
  it("cuenta un token por cada 3 caracteres de instrucciones, datos y esquema, redondeando arriba", () => {
    expect(estimateInputTokens(request)).toBe(Math.ceil((30 + 60 + schemaChars) / 3));
  });

  it("cuenta cada imagen como 2.048 tokens", () => {
    const image = { mediaType: "image/png" as const, base64: "AAAA" };
    expect(IMAGE_TOKENS).toBe(2048);
    expect(estimateInputTokens({ ...request, images: [image, image] })).toBe(
      estimateInputTokens(request) + 2 * 2048,
    );
  });

  it("suma el máximo de la respuesta", () => {
    expect(estimateTokens(request)).toBe(estimateInputTokens(request) + 500);
  });
});
