import { describe, expect, it } from "vitest";
import { readLegalOwner, readSiteUrl } from "./server-env";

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

describe("readSiteUrl", () => {
  it("devuelve el origen, sin la barra final", () => {
    expect(readSiteUrl({ NODE_ENV: "production", SITE_URL: "https://musica.example.test/" })).toBe(
      "https://musica.example.test",
    );
  });

  it.each(["", "musica.example.test", "http://musica.example.test", "https://x.test/es"])(
    "en producción falla con %j",
    (value) => {
      expect(() => readSiteUrl({ NODE_ENV: "production", SITE_URL: value })).toThrow("SITE_URL");
    },
  );

  it("en producción acepta http solo en este equipo, para las pruebas", () => {
    expect(readSiteUrl({ NODE_ENV: "production", SITE_URL: "http://localhost:3100" })).toBe(
      "http://localhost:3100",
    );
  });

  it("en desarrollo, sin ella, usa la de este equipo", () => {
    expect(readSiteUrl({ NODE_ENV: "development" })).toBe("http://localhost:3000");
  });
});
