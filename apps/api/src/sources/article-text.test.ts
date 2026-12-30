import { describe, expect, it } from "vitest";
import { articleSections } from "./article-text.js";

/** Con la forma de TextExtracts (`explaintext`, `exsectionformat=wiki`). El texto es inventado. */
const EXTRACT = [
  "La Sinfonía n.º 5 es una obra para orquesta.",
  "",
  "Tiene cuatro movimientos.[1]",
  "",
  "",
  "== Historia ==",
  "Se compuso entre 1804 y 1808.[cita requerida]",
  "",
  "=== Estreno ===",
  "Se estrenó en Viena.",
  "",
  "== Instrumentación ==",
  "La obra está escrita para la siguiente orquesta:",
  "",
  "== Discografía ==",
  "Karajan, 1962.",
  "",
  "== Referencias ==",
  "",
  "=== Notas ===",
  "Una nota.",
  "",
  "== Enlaces externos ==",
  "Partitura en IMSLP",
].join("\n");

describe("articleSections", () => {
  it("separa la introducción y cada sección en párrafos, con el título de su sección", () => {
    expect(articleSections(EXTRACT)).toEqual([
      {
        section: "",
        paragraphs: ["La Sinfonía n.º 5 es una obra para orquesta.", "Tiene cuatro movimientos."],
      },
      { section: "Historia", paragraphs: ["Se compuso entre 1804 y 1808."] },
      { section: "Historia > Estreno", paragraphs: ["Se estrenó en Viena."] },
      {
        section: "Instrumentación",
        paragraphs: ["La obra está escrita para la siguiente orquesta:"],
      },
    ]);
  });

  it.each([
    [
      "en",
      [
        "References",
        "Notes",
        "Bibliography",
        "Further reading",
        "External links",
        "See also",
        "Discography",
        "Recordings",
      ],
    ],
    [
      "es",
      [
        "Referencias",
        "Notas",
        "Bibliografía",
        "Enlaces externos",
        "Véase también",
        "Discografía",
        "Grabaciones",
      ],
    ],
    [
      "ca",
      [
        "Referències",
        "Notes",
        "Bibliografia",
        "Enllaços externs",
        "Vegeu també",
        "Discografia",
        "Enregistraments",
      ],
    ],
    [
      "de",
      [
        "Einzelnachweise",
        "Anmerkungen",
        "Literatur",
        "Weblinks",
        "Siehe auch",
        "Diskografie",
        "Diskographie",
        "Einspielungen",
      ],
    ],
  ])(
    "quita en %s referencias, bibliografía, enlaces y discografías, con sus subsecciones",
    (_, titles) => {
      for (const title of titles) {
        const text = `Intro.\n\n== ${title} ==\nNo debe salir.\n\n=== Sub ===\nTampoco.\n\n== Análisis ==\nSí.`;
        const sections = articleSections(text);
        expect(JSON.stringify(sections)).not.toContain("No debe salir");
        expect(JSON.stringify(sections)).not.toContain("Tampoco");
        expect(sections.map((s) => s.section)).toEqual(["", "Análisis"]);
      }
    },
  );

  it("quita las marcas de cita que a veces deja TextExtracts", () => {
    const [lead] = articleSections(
      "Texto[2] con marcas[a][nota 1][citation needed][Zitat benötigt] sueltas.",
    );
    expect(lead?.paragraphs).toEqual(["Texto con marcas sueltas."]);
  });

  it("no guarda HTML: quita las etiquetas que se cuelen", () => {
    const [lead] = articleSections('Un <b>texto</b> con <span class="x">etiquetas</span>.');
    expect(lead?.paragraphs).toEqual(["Un texto con etiquetas."]);
  });

  it("une las líneas sueltas de un mismo párrafo y quita los espacios de más", () => {
    const [lead] = articleSections("Primera línea\ny segunda   línea.\n\nOtro párrafo.");
    expect(lead?.paragraphs).toEqual(["Primera línea y segunda línea.", "Otro párrafo."]);
  });

  it("un artículo vacío no da secciones", () => {
    expect(articleSections("")).toEqual([]);
    expect(articleSections("== Referencias ==\n")).toEqual([]);
  });
});
