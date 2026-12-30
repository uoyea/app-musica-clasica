import { createHash } from "node:crypto";
import { describe, expect, it } from "vitest";
import {
  type LibraryIndex,
  LibraryIndexSchema,
  type LibraryPart,
  type LibraryTitle,
  checkLibrary,
  sha256,
  textPath,
} from "./library-index.js";

const hash = (text: string) => createHash("sha256").update(text, "utf8").digest("hex");

const BOOK_TEXT = [
  "== STORIES OF SYMPHONIC MUSIC ==",
  "A preface that is not loaded.",
  "== BEETHOVEN ==",
  "Beethoven was born in Bonn.",
  "A long quotation by another author.",
  "=== SYMPHONY IN C MINOR, NO. 5 ===",
  "The Fifth Symphony opens with four notes.",
  "== INDEX ==",
  "Beethoven, 1-20.",
].join("\n\n");

const BEETHOVEN =
  "== BEETHOVEN ==\n\nBeethoven was born in Bonn.\n\nA long quotation by another author.";
const FIFTH = "=== SYMPHONY IN C MINOR, NO. 5 ===\n\nThe Fifth Symphony opens with four notes.";

const part = (data: Partial<LibraryPart> & Pick<LibraryPart, "id" | "start">): LibraryPart => ({
  title: data.id,
  skip: [],
  sha256: "0".repeat(64),
  assignedTo: null,
  ...data,
});

function book(overrides: Partial<LibraryTitle> = {}): LibraryTitle {
  return {
    id: "gilman-stories",
    type: "BOOK",
    title: "Stories of Symphonic Music",
    authors: [{ name: "Lawrence Gilman", deathYear: 1939 }],
    translators: [],
    editionYear: 1907,
    license: "PUBLIC_DOMAIN",
    language: "en",
    url: "https://www.gutenberg.org/ebooks/57063",
    files: [
      {
        id: "book",
        url: "https://www.gutenberg.org/cache/epub/57063/pg57063-images.html",
        format: "GUTENBERG",
        parts: [
          part({
            id: "beethoven",
            title: "Beethoven",
            start: "BEETHOVEN",
            sha256: hash(BEETHOVEN),
            assignedTo: { composer: { wikidataId: "Q255" } },
          }),
          part({
            id: "fifth",
            title: "Symphony No. 5",
            start: "SYMPHONY IN C MINOR",
            sha256: hash(FIFTH),
            assignedTo: { work: { wikidataId: "Q188709" } },
          }),
          part({ id: "index", start: "INDEX" }),
        ],
      },
    ],
    ...overrides,
  };
}

const TEXTS = new Map([["texts/gilman-stories/book.txt", BOOK_TEXT]]);
const check = (titles: LibraryTitle[], texts = TEXTS, year = 2026) =>
  checkLibrary({ titles }, texts, { year });

describe("índice del manual y los libros", () => {
  describe("esquema", () => {
    const valid = (): LibraryIndex => ({ titles: [book()] });

    it("acepta un índice correcto", () => {
      expect(LibraryIndexSchema.safeParse(valid()).success).toBe(true);
    });

    it("rechaza los campos desconocidos", () => {
      const index = valid() as unknown as { titles: Record<string, unknown>[] };
      index.titles[0]!.extra = 1;
      expect(LibraryIndexSchema.safeParse(index).success).toBe(false);
    });

    it("solo acepta direcciones HTTPS de Gutenberg, LibreTexts y Wikisource", () => {
      for (const url of [
        "http://www.gutenberg.org/ebooks/57063",
        "https://example.org/libro.html",
        "https://en.wikipedia.org/wiki/Beethoven",
      ]) {
        const index = valid();
        index.titles[0]!.files[0]!.url = url;
        expect(LibraryIndexSchema.safeParse(index).success, url).toBe(false);
      }
    });

    it("una parte va a una obra o a un compositor, nunca a los dos", () => {
      const index = valid() as unknown as {
        titles: { files: { parts: { assignedTo: unknown }[] }[] }[];
      };
      index.titles[0]!.files[0]!.parts[0]!.assignedTo = {
        work: { wikidataId: "Q188709" },
        composer: { wikidataId: "Q255" },
      };
      expect(LibraryIndexSchema.safeParse(index).success).toBe(false);
    });

    it("guarda cada texto en su carpeta", () => {
      expect(textPath({ id: "gilman-stories" }, { id: "book" })).toBe(
        "texts/gilman-stories/book.txt",
      );
    });
  });

  describe("partes", () => {
    it("cada parte va de su principio al de la siguiente, y lo de antes de la primera no se carga", () => {
      const { problems, parts, unassigned } = check([book()]);

      expect(problems).toEqual([]);
      expect(parts.map((p) => [p.part.id, p.text])).toEqual([
        ["beethoven", BEETHOVEN],
        ["fifth", FIFTH],
      ]);
      expect(parts.some((p) => p.text.includes("preface"))).toBe(false);
      // El índice del libro no tiene obra ni compositor: no se carga, pero se cuenta.
      expect(unassigned).toBe(1);
      expect(parts[0]).toMatchObject({
        documentTitle: "Stories of Symphonic Music — Beethoven",
        author: "Lawrence Gilman",
      });
    });

    it("los párrafos que se saltan no entran, y la huella es la del texto sin ellos", () => {
      const text = "== BEETHOVEN ==\n\nBeethoven was born in Bonn.";
      const title = book();
      title.files[0]!.parts[0] = {
        ...title.files[0]!.parts[0]!,
        skip: ["A long quotation"],
        sha256: hash(text),
      };
      const { problems, parts } = check([title]);
      expect(problems).toEqual([]);
      expect(parts[0]!.text).toBe(text);
    });

    it("una huella que no coincide se rechaza con la huella calculada", () => {
      const title = book();
      title.files[0]!.parts[0]!.sha256 = hash("otro texto");
      const { problems, parts } = check([title]);
      expect(problems).toEqual([
        {
          code: "HASH_MISMATCH",
          at: "gilman-stories/book/beethoven",
          detail: hash(BEETHOVEN),
        },
      ]);
      // Con un problema, no se carga nada.
      expect(parts).toEqual([]);
    });

    it("un principio que no está después del de la parte anterior se rechaza", () => {
      const missing = book();
      missing.files[0]!.parts[0]!.start = "MOZART";
      expect(check([missing]).problems.map((p) => p.code)).toEqual(["PART_START_NOT_FOUND"]);

      // Fuera de orden: el índice ya no está después de la parte anterior.
      const unordered = book();
      unordered.files[0]!.parts.reverse();
      expect(check([unordered]).problems.map((p) => p.code)).toContain("PART_START_NOT_FOUND");
    });

    it("un principio repetido es el primero después de la parte anterior, y vale el título completo", () => {
      const title = book();
      title.files[0]!.parts[1]!.start = "=== SYMPHONY IN C MINOR";
      title.files[0]!.parts[2]!.start = "== INDEX ==";
      const first = check([title]);
      expect(first.problems).toEqual([]);
      expect(first.parts.map((p) => p.text)).toEqual([BEETHOVEN, FIFTH]);

      // «Beethoven» empieza un párrafo de la primera parte y otro del índice del libro: tras el
      // principio de la sinfonía, el primero que coincide es el del índice.
      const repeated = book();
      repeated.files[0]!.parts[2]!.start = "Beethoven";
      repeated.files[0]!.parts[1]!.sha256 = hash(`${FIFTH}\n\n== INDEX ==`);
      const second = check([repeated]);
      expect(second.problems).toEqual([]);
      expect(second.parts[1]!.text).toBe(`${FIFTH}\n\n== INDEX ==`);
    });

    it("un párrafo que se salta y no está en la parte se rechaza", () => {
      const title = book();
      title.files[0]!.parts[0]!.skip = ["The Fifth Symphony"];
      expect(check([title]).problems.map((p) => p.code)).toContain("PART_SKIP_NOT_FOUND");
    });

    it("un archivo sin texto descargado se rechaza", () => {
      expect(check([book()], new Map()).problems).toEqual([
        {
          code: "MISSING_FILE",
          at: "gilman-stories/book",
          detail: textPath(book(), { id: "book" }),
        },
      ]);
    });

    it("un id repetido se rechaza", () => {
      const twice = check([book(), book()]);
      expect(twice.problems).toContainEqual({ code: "DUPLICATE_ID", at: "gilman-stories" });

      const parts = book();
      parts.files[0]!.parts[1]!.id = "beethoven";
      expect(check([parts]).problems).toContainEqual({
        code: "DUPLICATE_ID",
        at: "gilman-stories/book/beethoven",
      });
    });

    it("dos partes asignadas con el mismo título de documento se rechazan", () => {
      // La base de datos no distingue dos documentos con el mismo tipo, idioma, título y revisión.
      const title = book();
      title.files[0]!.parts[1]!.title = "Beethoven";
      expect(check([title]).problems).toEqual([
        {
          code: "DUPLICATE_TITLE",
          at: "gilman-stories/book/fifth",
          detail: "Stories of Symphonic Music — Beethoven",
        },
      ]);
    });

    it("un título de documento de más de 300 caracteres se rechaza", () => {
      const title = book({ title: "S".repeat(200) });
      title.files[0]!.parts[0]!.title = "B".repeat(150);
      expect(check([title]).problems.map((p) => p.code)).toContain("TITLE_TOO_LONG");
    });
  });

  describe("dominio público y licencias", () => {
    it("un libro entra si han pasado 80 años completos desde la muerte de su autor", () => {
      expect(check([book({ authors: [{ name: "A", deathYear: 1945 }] })]).problems).toEqual([]);
      expect(check([book({ authors: [{ name: "A", deathYear: 1946 }] })]).problems).toEqual([
        { code: "NOT_PUBLIC_DOMAIN", at: "gilman-stories", detail: "A" },
      ]);
    });

    it("sin año de muerte, el libro no entra", () => {
      expect(check([book({ authors: [{ name: "A", deathYear: null }] })]).problems).toEqual([
        { code: "MISSING_DEATH_YEAR", at: "gilman-stories", detail: "A" },
      ]);
    });

    it("el traductor también tiene que cumplir los 80 años", () => {
      const title = book({ translators: [{ name: "T", deathYear: 1960 }] });
      expect(check([title]).problems).toEqual([
        { code: "NOT_PUBLIC_DOMAIN", at: "gilman-stories", detail: "T" },
      ]);
    });

    it("en el Grove cuenta el autor de cada artículo", () => {
      const title = book();
      title.files[0]!.parts[0]!.authors = [{ name: "Grove contributor", deathYear: 1950 }];
      expect(check([title]).problems).toEqual([
        {
          code: "NOT_PUBLIC_DOMAIN",
          at: "gilman-stories/book/beethoven",
          detail: "Grove contributor",
        },
      ]);

      title.files[0]!.parts[0]!.authors = [{ name: "George Grove", deathYear: 1900 }];
      const { problems, parts } = check([title]);
      expect(problems).toEqual([]);
      expect(parts[0]!.author).toBe("George Grove");
    });

    it("una licencia NC o ND, o la que no toca al tipo, se rechaza", () => {
      expect(check([book({ license: "CC BY-NC-SA 4.0" })]).problems).toEqual([
        { code: "LICENSE_NOT_ALLOWED", at: "gilman-stories", detail: "CC BY-NC-SA 4.0" },
      ]);
      expect(check([book({ license: "CC BY-SA 4.0" })]).problems.map((p) => p.code)).toEqual([
        "LICENSE_NOT_ALLOWED",
      ]);
      expect(
        check([book({ type: "TEXTBOOK", license: "CC BY-ND 4.0" })]).problems.map((p) => p.code),
      ).toEqual(["LICENSE_NOT_ALLOWED"]);
    });

    it("el manual, con licencia CC BY-SA 4.0, no necesita los años de muerte", () => {
      const textbook = book({
        type: "TEXTBOOK",
        license: "CC BY-SA 4.0",
        authors: [
          { name: "Alan Clark", deathYear: null },
          { name: "Thomas Heflin", deathYear: null },
        ],
      });
      const { problems, parts } = check([textbook]);
      expect(problems).toEqual([]);
      expect(parts[0]!.author).toBe("Alan Clark; Thomas Heflin");
    });
  });

  it("la huella es SHA-256 en hexadecimal", () => {
    expect(sha256("abc")).toBe("ba7816bf8f01cfea414140de5dae2223b00361a396177a9cb410ff61f20015ad");
  });
});
