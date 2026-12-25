import { describe, expect, it } from "vitest";
import { validateEnv } from "./env.js";

const VALID = {
  DATABASE_URL: "postgresql://u:p@localhost:5434/bd",
  SUPERADMIN_EMAIL: "Jefa@Example.test",
  GOOGLE_CLIENT_ID: "id",
  GOOGLE_CLIENT_SECRET: "secreto",
  GOOGLE_CALLBACK_URL: "http://localhost:3000/api/auth/google/callback",
  JWT_ACCESS_SECRET: "a".repeat(32),
  COOKIE_SECRET: "b".repeat(32),
};

describe("validateEnv", () => {
  it("usa los valores por defecto y pasa a minúsculas el correo del SuperAdmin", () => {
    expect(validateEnv(VALID)).toEqual({
      ...VALID,
      SUPERADMIN_EMAIL: "jefa@example.test",
      API_PORT: 3001,
      TRUST_PROXY: 0,
      LOG_LEVEL: "info",
    });
  });

  it.each(Object.keys(VALID))("falla e indica la variable si falta %s", (name) => {
    expect(() => validateEnv({ ...VALID, [name]: undefined })).toThrow(name);
    expect(() => validateEnv({ ...VALID, [name]: "" })).toThrow(name);
  });

  it.each([
    ["API_PORT", "70000"],
    ["SUPERADMIN_EMAIL", "no-es-un-correo"],
    ["JWT_ACCESS_SECRET", "corto"],
    ["COOKIE_SECRET", "corto"],
    ["GOOGLE_CALLBACK_URL", "http://musica.example/api/auth/google/callback"],
    ["GOOGLE_CALLBACK_URL", "https://musica.example/otra"],
    ["GOOGLE_TOKEN_URL", "https://malo.example/token"],
    ["TRUST_PROXY", "true"],
    ["LOG_LEVEL", "verbose"],
  ])("rechaza %s=%s", (name, value) => {
    expect(() => validateEnv({ ...VALID, [name]: value })).toThrow(name);
  });

  it("no enseña los valores en el error", () => {
    expect(() => validateEnv({ ...VALID, JWT_ACCESS_SECRET: "clave-corta" })).not.toThrow(
      /clave-corta/,
    );
  });

  it("admite https en producción y un Google falso solo en este equipo", () => {
    const env = validateEnv({
      ...VALID,
      GOOGLE_CALLBACK_URL: "https://musica.example/api/auth/google/callback",
      GOOGLE_TOKEN_URL: "http://127.0.0.1:9999/token",
      GOOGLE_USERINFO_URL: "",
    });
    expect(env.GOOGLE_TOKEN_URL).toBe("http://127.0.0.1:9999/token");
    expect(env.GOOGLE_USERINFO_URL).toBeUndefined();
  });
});
