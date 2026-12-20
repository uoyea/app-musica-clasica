import { describe, expect, it } from "vitest";
import ca from "../../messages/ca.json";
import es from "../../messages/es.json";

function keys(object: object, prefix = ""): string[] {
  return Object.entries(object).flatMap(([key, value]) =>
    typeof value === "object" && value !== null
      ? keys(value, `${prefix}${key}.`)
      : [`${prefix}${key}`],
  );
}

function emptyValues(object: object): unknown[] {
  return Object.values(object).flatMap((value) =>
    typeof value === "object" && value !== null ? emptyValues(value) : value === "" ? [value] : [],
  );
}

describe("traducciones", () => {
  it("el castellano y el catalán tienen los mismos textos", () => {
    expect(keys(ca).sort()).toEqual(keys(es).sort());
  });

  it("no hay textos vacíos", () => {
    expect([...emptyValues(es), ...emptyValues(ca)]).toEqual([]);
  });
});
