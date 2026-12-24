import { ERROR_CODES, LEVELS, SIGN_IN_ERRORS } from "@music/schemas";
import { describe, expect, it } from "vitest";
import ca from "../../messages/ca.json";
import es from "../../messages/es.json";

/** Cada texto con su clave completa. */
function texts(object: object, prefix = ""): [string, string][] {
  return Object.entries(object).flatMap(([key, value]) =>
    typeof value === "object" && value !== null
      ? texts(value, `${prefix}${key}.`)
      : [[`${prefix}${key}`, String(value)] as [string, string]],
  );
}

/** Variables y etiquetas de un texto: {name}, <link>. */
const placeholders = (text: string) => [...text.matchAll(/\{\w+|<\/?\w+>/g)].map(String).sort();

describe("traducciones", () => {
  it("el castellano y el catalán tienen los mismos textos, con las mismas variables", () => {
    const shape = (messages: object) =>
      Object.fromEntries(texts(messages).map(([key, text]) => [key, placeholders(text)]));
    expect(shape(ca)).toEqual(shape(es));
  });

  it("no hay textos vacíos", () => {
    expect([...texts(es), ...texts(ca)].filter(([, text]) => text.trim() === "")).toEqual([]);
  });

  it("cada código y cada nivel de la API tiene su texto", () => {
    expect(Object.keys(es.Errors).sort()).toEqual([...ERROR_CODES].sort());
    expect(Object.keys(es.SignIn.errors).sort()).toEqual([...SIGN_IN_ERRORS].sort());
    expect(Object.keys(es.Levels).sort()).toEqual([...LEVELS].sort());
  });
});
