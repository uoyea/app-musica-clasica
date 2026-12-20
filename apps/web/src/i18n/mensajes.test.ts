import { describe, expect, it } from "vitest";
import ca from "../../messages/ca.json";
import es from "../../messages/es.json";

function claves(objeto: object, prefijo = ""): string[] {
  return Object.entries(objeto).flatMap(([clave, valor]) =>
    typeof valor === "object" && valor !== null
      ? claves(valor, `${prefijo}${clave}.`)
      : [`${prefijo}${clave}`],
  );
}

function vacios(objeto: object): unknown[] {
  return Object.values(objeto).flatMap((valor) =>
    typeof valor === "object" && valor !== null ? vacios(valor) : valor === "" ? [valor] : [],
  );
}

describe("traducciones", () => {
  it("el castellano y el catalán tienen los mismos textos", () => {
    expect(claves(ca).sort()).toEqual(claves(es).sort());
  });

  it("no hay textos vacíos", () => {
    expect([...vacios(es), ...vacios(ca)]).toEqual([]);
  });
});
