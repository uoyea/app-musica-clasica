import { describe, expect, it } from "vitest";
import { addFacet, facetsFromParams, removeFacet, searchParamsFor } from "./search-filters";

const params = (query: string) => new URLSearchParams(query);

describe("filtros de la búsqueda en la dirección (specs/facetas.md)", () => {
  it("lee el texto, los filtros elegidos y los quitados", () => {
    expect(
      facetsFromParams(
        params("q=piano+bach&scoring=WIND_BAND&epoch=CLASSICAL&asText=scoring:PIANO"),
      ),
    ).toEqual({
      q: "piano bach",
      chosen: [
        { kind: "scoring", value: "WIND_BAND" },
        { kind: "epoch", value: "CLASSICAL" },
      ],
      asText: [{ kind: "scoring", value: "PIANO" }],
    });
  });

  it("descarta los códigos que no existen en vez de fallar", () => {
    expect(facetsFromParams(params("scoring=KAZOO&form=SONATA&asText=mood:CALM"))).toEqual({
      q: "",
      chosen: [{ kind: "form", value: "SONATA" }],
      asText: [],
    });
  });

  it("quitar un filtro reconocido en el texto lo pide como texto; quitar uno elegido, lo borra", () => {
    const current = facetsFromParams(params("q=piano+y+banda&scoring=VIOLIN"));
    expect(removeFacet(current, { kind: "scoring", value: "PIANO" }).asText).toEqual([
      { kind: "scoring", value: "PIANO" },
    ]);
    expect(removeFacet(current, { kind: "scoring", value: "VIOLIN" }).chosen).toEqual([]);
  });

  it("añadir un filtro no lo repite, y la forma, la época y el género son uno cada uno", () => {
    let state = facetsFromParams(params("q=bach&epoch=BAROQUE"));
    state = addFacet(state, { kind: "epoch", value: "CLASSICAL" });
    state = addFacet(state, { kind: "scoring", value: "PIANO" });
    state = addFacet(state, { kind: "scoring", value: "PIANO" });
    expect(state.chosen).toEqual([
      { kind: "epoch", value: "CLASSICAL" },
      { kind: "scoring", value: "PIANO" },
    ]);
  });

  it("vuelve a escribir la dirección con el mismo formato que lee", () => {
    const state = facetsFromParams(params("q=lied&scoring=PIANO&scoring=VOICE&asText=form:SONG"));
    expect(searchParamsFor(state).toString()).toBe(
      "q=lied&scoring=PIANO&scoring=VOICE&asText=form%3ASONG",
    );
    expect(facetsFromParams(searchParamsFor(state))).toEqual(state);
  });
});
