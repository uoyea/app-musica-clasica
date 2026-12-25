import { describe, expect, it } from "vitest";
import { readLegalOwner } from "./server-env";

const VALID = { LEGAL_OWNER_NAME: "Persona Ejemplo", LEGAL_CONTACT_EMAIL: "hola@example.test" };

describe("readLegalOwner", () => {
  it("devuelve el responsable", () => {
    expect(readLegalOwner({ NODE_ENV: "production", ...VALID })).toEqual({
      name: "Persona Ejemplo",
      email: "hola@example.test",
    });
  });

  it.each([{}, { ...VALID, LEGAL_OWNER_NAME: " " }, { ...VALID, LEGAL_CONTACT_EMAIL: "nada" }])(
    "en producción falla con %j",
    (env) => {
      expect(() => readLegalOwner({ NODE_ENV: "production", ...env })).toThrow("LEGAL_");
    },
  );

  it("en desarrollo deja ver qué falta", () => {
    expect(readLegalOwner({ NODE_ENV: "development" }).name).toBe("[LEGAL_OWNER_NAME]");
  });
});
