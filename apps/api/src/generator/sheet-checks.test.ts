import type { AiFact, Claim, SheetDraft, SheetTranslation } from "@music/schemas";
import { describe, expect, it } from "vitest";
import {
  type CheckContext,
  type CheckFragment,
  checkSheet,
  claimIsBacked,
  factIsBacked,
  numbersIn,
  translationMatches,
} from "./sheet-checks.js";

const WIKI = "00000000-0000-4000-8000-000000000001";
const BOOK = "00000000-0000-4000-8000-000000000002";
const OTHER = "00000000-0000-4000-8000-000000000003";

const fragments = new Map<string, CheckFragment>([
  [
    WIKI,
    { type: "WIKIPEDIA", text: "Se estrenó el 22 de diciembre de 1808 en el Theater an der Wien." },
  ],
  [BOOK, { type: "BOOK", text: "La sinfonía dura unos 33 minutos." }],
]);
const context: CheckContext = {
  fragments,
  verifiedNumbers: new Set(["5", "1770", "1827"]),
  verifiedKinds: new Set(["YEAR"]),
  titles: ["Theater an der Wien"],
};
const claim = (text: string, ids = [WIKI]): Claim => ({ text, fragmentIds: ids });

describe("cifras de una afirmación (F-03)", () => {
  it("toma los números escritos con dígitos, sin ceros a la izquierda", () => {
    expect(numbersIn("El 05 de mayo de 1808, op. 67 n.º 2")).toEqual(["5", "1808", "67", "2"]);
    expect(numbersIn("Sin cifras")).toEqual([]);
  });

  it("vale si cada cifra está en sus fragmentos o en los datos verificados", () => {
    expect(claimIsBacked(claim("Se estrenó en 1808."), context)).toBe(true);
    expect(claimIsBacked(claim("Es la Sinfonía n.º 5 de Beethoven (1770-1827)."), context)).toBe(
      true,
    );
    expect(claimIsBacked(claim("Se estrenó en 1809."), context)).toBe(false);
  });

  it("no vale una cifra que solo está en un libro, ni un fragmento que no es de la obra", () => {
    expect(claimIsBacked(claim("Dura unos 33 minutos.", [BOOK]), context)).toBe(false);
    expect(claimIsBacked(claim("Es una obra intensa.", [BOOK]), context)).toBe(true);
    expect(claimIsBacked(claim("Se estrenó en 1808.", [WIKI, OTHER]), context)).toBe(false);
  });
});

describe("copia de la fuente (fichas extensas)", () => {
  it("una afirmación que repite 8 palabras seguidas de su fragmento no vale", () => {
    expect(claimIsBacked(claim("Se estrenó el 22 de diciembre de 1808 en Viena."), context)).toBe(
      false,
    );
    expect(claimIsBacked(claim("Se estrenó en Viena el 22 de diciembre de 1808."), context)).toBe(
      true,
    );
  });

  it("repetir un título no es copia", () => {
    // Son 9 palabras seguidas del fragmento, pero 4 son el nombre de la sala.
    expect(
      claimIsBacked(claim("Fue en diciembre de 1808 en el Theater an der Wien."), context),
    ).toBe(true);
    expect(
      claimIsBacked(claim("Fue en diciembre de 1808 en el Theater an der Wien."), {
        ...context,
        titles: [],
      }),
    ).toBe(false);
  });
});

describe("datos que encuentra la IA (F-03)", () => {
  const fact = (changes: Partial<AiFact> = {}): AiFact => ({
    kind: "PREMIERE_DATE",
    value: "22 de diciembre de 1808",
    fragmentId: WIKI,
    quote: "el 22 de  diciembre de 1808",
    ...changes,
  });

  it("vale si la cita está en el fragmento, sin contar espacios ni mayúsculas", () => {
    expect(factIsBacked(fact(), context)).toBe(true);
    expect(
      factIsBacked(fact({ quote: "EL 22 DE DICIEMBRE", value: "22 de diciembre" }), context),
    ).toBe(true);
  });

  it("no vale con una cita inventada, una cifra ajena, un libro o un dato ya verificado", () => {
    expect(factIsBacked(fact({ quote: "el 23 de diciembre de 1808" }), context)).toBe(false);
    expect(factIsBacked(fact({ value: "23 de diciembre de 1808" }), context)).toBe(false);
    expect(factIsBacked(fact({ fragmentId: BOOK, quote: "33 minutos" }), context)).toBe(false);
    expect(factIsBacked(fact({ fragmentId: OTHER }), context)).toBe(false);
    expect(factIsBacked(fact({ kind: "YEAR", value: "1808", quote: "1808" }), context)).toBe(false);
  });

  it("no vale un dato que no dice nada, aunque traiga una cita real", () => {
    for (const value of ["No disponible", "Desconocido", "No consta en el fragmento"]) {
      expect(factIsBacked(fact({ kind: "INSTRUMENTS", value }), context)).toBe(false);
    }
  });
});

const draft = (): SheetDraft => ({
  about: {
    parts: [
      {
        part: "ORIGIN",
        paragraphs: [
          { claims: [claim("Se estrenó en 1808."), claim("Se estrenó en 1809.")] },
          { claims: [claim("Dura unos 33 minutos.", [BOOK])] },
        ],
        deeper: [],
      },
      { part: "PREMIERE", paragraphs: [{ claims: [claim("Gustó en 1809.")] }], deeper: [] },
    ],
  },
  overview: { paragraphs: [{ claims: [claim("Tiene 4 movimientos.")] }], deeper: [] },
  analysis: {
    movements: [{ title: "Allegro", paragraph: { claims: [claim("Abre en 1808.")] } }],
    deeper: [],
  },
  facts: [
    {
      kind: "PREMIERE_PLACE",
      value: "Theater an der Wien",
      fragmentId: WIKI,
      quote: "Theater an der Wien",
    },
  ],
});

const translation = (): SheetTranslation => ({
  about: {
    parts: [
      {
        part: "ORIGIN",
        paragraphs: [
          { claims: [claim("Es va estrenar el 1808."), claim("Es va estrenar el 1809.")] },
          { claims: [claim("Dura uns 33 minuts.", [BOOK])] },
        ],
        deeper: [],
      },
      { part: "PREMIERE", paragraphs: [{ claims: [claim("Va agradar el 1809.")] }], deeper: [] },
    ],
  },
  overview: { paragraphs: [{ claims: [claim("Té 4 moviments.")] }], deeper: [] },
  analysis: {
    movements: [{ title: "Allegro", paragraph: { claims: [claim("Obre el 1808.")] } }],
    deeper: [],
  },
  facts: [{ kind: "PREMIERE_PLACE", value: "Theater an der Wien" }],
});

describe("comprobación de la ficha (F-03)", () => {
  it("quita las afirmaciones sin respaldo y lo que se queda vacío", () => {
    const checked = checkSheet(draft(), translation(), context);
    // «Estreno y recepción» se queda sin nada y desaparece; «Origen y composición» sigue.
    expect(checked.about).toEqual({
      parts: [
        { part: "ORIGIN", paragraphs: [{ claims: [claim("Se estrenó en 1808.")] }], deeper: [] },
      ],
    });
    // El «4» no está en su fragmento: «Cómo es» se queda sin su único párrafo y no se publica.
    expect(checked.overview).toBeNull();
    expect(checked.analysis?.movements.map((movement) => movement.title)).toEqual(["Allegro"]);
    expect(checked.discardedClaims).toBe(4);
    expect(checked.facts).toHaveLength(1);
    expect(checked.discardedFacts).toBe(0);
    expect([...checked.fragmentIds]).toEqual([WIKI]);
    expect(checked.translation).toEqual({
      about: {
        parts: [
          {
            part: "ORIGIN",
            paragraphs: [{ claims: [claim("Es va estrenar el 1808.")] }],
            deeper: [],
          },
        ],
      },
      overview: null,
      analysis: {
        movements: [{ title: "Allegro", paragraph: { claims: [claim("Obre el 1808.")] } }],
        deeper: [],
      },
      facts: [{ kind: "PREMIERE_PLACE", value: "Theater an der Wien" }],
    });
  });

  it("«Forma y análisis» pierde los movimientos sin respaldo, y sin ninguno no se publica", () => {
    const sheet = draft();
    sheet.overview = { paragraphs: [{ claims: [claim("Es para orquesta.")] }], deeper: [] };
    sheet.analysis!.movements.push({
      title: "Scherzo",
      paragraph: { claims: [claim("Dura 99.")] },
    });
    const checked = checkSheet(sheet, null, context);
    expect(checked.overview).toEqual(sheet.overview);
    expect(checked.analysis?.movements.map((movement) => movement.title)).toEqual(["Allegro"]);
    expect(checked.translation).toBeNull();

    sheet.analysis!.movements.shift();
    expect(checkSheet(sheet, null, context).analysis).toBeNull();
  });

  it("descarta la traducción si cambia las cifras, las citas o la estructura", () => {
    expect(translationMatches(draft(), translation())).toBe(true);
    const numbers = translation();
    numbers.about!.parts[0]!.paragraphs[0]!.claims[0] = claim("Es va estrenar el 1810.");
    expect(translationMatches(draft(), numbers)).toBe(false);
    const cites = translation();
    cites.about!.parts[0]!.paragraphs[0]!.claims[0] = claim("Es va estrenar el 1808.", [BOOK]);
    expect(translationMatches(draft(), cites)).toBe(false);
    const missing = translation();
    missing.analysis!.movements.push(missing.analysis!.movements[0]!);
    expect(translationMatches(draft(), missing)).toBe(false);
    const facts = translation();
    facts.facts = [];
    expect(translationMatches(draft(), facts)).toBe(false);
    expect(translationMatches(draft(), { ...translation(), overview: null })).toBe(false);
    const part = translation();
    part.about!.parts.pop();
    expect(translationMatches(draft(), part)).toBe(false);
    expect(checkSheet(draft(), numbers, context).translation).toBeNull();
  });

  it("solo guarda un dato de cada clase", () => {
    const sheet = draft();
    sheet.facts.push({ ...sheet.facts[0]! });
    const checked = checkSheet(sheet, null, context);
    expect(checked.facts).toHaveLength(1);
    expect(checked.discardedFacts).toBe(1);
  });
});
