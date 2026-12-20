import { describe, expect, it } from "vitest";
import { validarEntorno } from "./entorno.js";

const DATABASE_URL = "postgresql://u:p@localhost:5434/bd";

describe("validarEntorno", () => {
  it("usa el puerto 3001 si no se indica otro", () => {
    expect(validarEntorno({ DATABASE_URL })).toEqual({ DATABASE_URL, API_PORT: 3001 });
  });

  it("falla e indica la variable si falta la base de datos", () => {
    expect(() => validarEntorno({})).toThrow("DATABASE_URL");
  });

  it("rechaza un puerto fuera de rango", () => {
    expect(() => validarEntorno({ DATABASE_URL, API_PORT: "70000" })).toThrow("API_PORT");
  });
});
