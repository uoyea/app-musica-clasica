import { describe, expect, it } from "vitest";
import { scoringGroups } from "./scoring-groups.js";

const groups = (...args: Parameters<typeof scoringGroups>) => [...scoringGroups(...args)].sort();

describe("grupos del cuestionario (F-12)", () => {
  it("salen de la plantilla", () => {
    expect(groups(["ORCHESTRA"], "ORCHESTRAL")).toEqual(["ORCHESTRA"]);
    expect(groups(["PIANO"], "KEYBOARD")).toEqual(["PIANO"]);
    expect(groups(["VIOLIN", "PIANO"], "CHAMBER")).toEqual(["FEW_INSTRUMENTS"]);
    expect(groups(["STRING_QUARTET"], "CHAMBER")).toEqual(["FEW_INSTRUMENTS"]);
    expect(groups(["VOICE", "PIANO"], "VOCAL")).toEqual(["VOICES"]);
    expect(groups(["CHOIR", "ORCHESTRA"], "VOCAL")).toEqual(["ORCHESTRA", "VOICES"]);
    expect(groups(["PIANO", "ORCHESTRA"], "ORCHESTRAL")).toEqual(["ORCHESTRA"]);
  });

  it("un instrumento solo que no es el piano no es «pocos instrumentos» ni «piano»", () => {
    expect(groups(["VIOLIN"], "CHAMBER")).toEqual([]);
  });

  it("sin plantilla, salen del género, y el teclado no da piano", () => {
    expect(groups([], "VOCAL")).toEqual(["VOICES"]);
    expect(groups([], "ORCHESTRAL")).toEqual(["ORCHESTRA"]);
    expect(groups([], "CHAMBER")).toEqual(["FEW_INSTRUMENTS"]);
    expect(groups([], "KEYBOARD")).toEqual([]);
    expect(groups([], "STAGE")).toEqual([]);
    expect(groups([], null)).toEqual([]);
  });

  it("con plantilla, el género no añade nada", () => {
    expect(groups(["PIANO"], "VOCAL")).toEqual(["PIANO"]);
  });
});
