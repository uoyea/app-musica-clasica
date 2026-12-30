import { describe, expect, it } from "vitest";
import { type LibraryHttp, fetchLibrary } from "./library-fetch.js";
import type { LibraryIndex } from "./library-index.js";

const GUTENBERG_URL = "https://www.gutenberg.org/cache/epub/57063/pg57063-images.html";
const LIBRETEXTS_URL =
  "https://human.libretexts.org/Bookshelves/Music/Music_Appreciation/Understanding_Music_-_Past_and_Present_(Clark_et_al.)/05%3A_Music_of_the_Classical_Period/5.04%3A_Music_of_Wolfgang_Amadeus_Mozart_(1756-1791)";
const WIKISOURCE_URL =
  "https://en.wikisource.org/wiki/A_Dictionary_of_Music_and_Musicians/Mozart,_Wolfgang_Amadeus";

const index: LibraryIndex = {
  titles: [
    {
      id: "gilman-stories",
      type: "BOOK",
      title: "Stories of Symphonic Music",
      authors: [{ name: "Lawrence Gilman", deathYear: 1939 }],
      translators: [],
      editionYear: 1907,
      license: "PUBLIC_DOMAIN",
      language: "en",
      url: "https://www.gutenberg.org/ebooks/57063",
      files: [{ id: "book", url: GUTENBERG_URL, format: "GUTENBERG", parts: [] }],
    },
    {
      id: "understanding-music",
      type: "TEXTBOOK",
      title: "Understanding Music: Past and Present",
      authors: [{ name: "Alan Clark", deathYear: null }],
      translators: [],
      editionYear: 2015,
      license: "CC BY-SA 4.0",
      language: "en",
      url: LIBRETEXTS_URL,
      files: [{ id: "mozart", url: LIBRETEXTS_URL, format: "LIBRETEXTS", parts: [] }],
    },
    {
      id: "grove-1900",
      type: "BOOK",
      title: "A Dictionary of Music and Musicians",
      authors: [{ name: "George Grove", deathYear: 1900 }],
      translators: [],
      editionYear: 1900,
      license: "PUBLIC_DOMAIN",
      language: "en",
      url: "https://en.wikisource.org/wiki/A_Dictionary_of_Music_and_Musicians",
      files: [{ id: "mozart", url: WIKISOURCE_URL, format: "WIKISOURCE", parts: [] }],
    },
  ],
};

/** La red falsa: responde por dirección y guarda lo que se pidió. */
class FakeHttp implements LibraryHttp {
  requested: string[] = [];
  wikisourceMissing = false;

  async getText(url: URL): Promise<string> {
    this.requested.push(url.toString());
    if (url.toString() === GUTENBERG_URL) {
      return `<html><body><div id="pg-start-separator">*** START OF THE PROJECT GUTENBERG EBOOK X ***</div>
<h2>BEETHOVEN</h2><p>Beethoven was born in Bonn.</p>
<div id="pg-end-separator">*** END OF THE PROJECT GUTENBERG EBOOK X ***</div></body></html>`;
    }
    if (url.toString() === LIBRETEXTS_URL) {
      return `<html><body><div class="mt-content-container"><p>Mozart was born in Salzburg.</p></div></body></html>`;
    }
    throw new Error(`Dirección inesperada: ${url.toString()}`);
  }

  async getJson(url: URL): Promise<unknown> {
    this.requested.push(url.toString());
    const title = url.searchParams.get("titles");
    if (this.wikisourceMissing) return { query: { pages: [{ title, missing: true }] } };
    return {
      query: {
        pages: [
          {
            title,
            extract:
              "MOZART, Wolfgang Amadeus, was born at Salzburg.\nHe died in Vienna.\n\n\n== Works ==\nHis works are many.",
          },
        ],
      },
    };
  }
}

describe("descarga del manual y los libros", () => {
  it("descarga cada archivo y lo guarda limpio en su ruta", async () => {
    const http = new FakeHttp();
    const result = await fetchLibrary(index, http, new Map());

    expect(result).toEqual([
      {
        path: "texts/gilman-stories/book.txt",
        status: "NEW",
        text: "== BEETHOVEN ==\n\nBeethoven was born in Bonn.",
      },
      {
        path: "texts/understanding-music/mozart.txt",
        status: "NEW",
        text: "Mozart was born in Salzburg.",
      },
      {
        path: "texts/grove-1900/mozart.txt",
        status: "NEW",
        text: "MOZART, Wolfgang Amadeus, was born at Salzburg.\n\nHe died in Vienna.\n\n== Works ==\n\nHis works are many.",
      },
    ]);
  });

  it("el Grove se lee en texto con TextExtracts, por la API de Wikisource", async () => {
    const http = new FakeHttp();
    await fetchLibrary(index, http, new Map());
    const api = new URL(http.requested.find((url) => url.includes("wikisource"))!);
    expect(api.hostname).toBe("en.wikisource.org");
    expect(api.pathname).toBe("/w/api.php");
    expect(api.searchParams.get("prop")).toBe("extracts");
    expect(api.searchParams.get("explaintext")).toBe("1");
    expect(api.searchParams.get("titles")).toBe(
      "A Dictionary of Music and Musicians/Mozart, Wolfgang Amadeus",
    );
  });

  it("dice qué textos han cambiado y cuáles siguen igual", async () => {
    const result = await fetchLibrary(
      index,
      new FakeHttp(),
      new Map([
        ["texts/gilman-stories/book.txt", "== BEETHOVEN ==\n\nBeethoven was born in Bonn."],
        ["texts/understanding-music/mozart.txt", "Otro texto."],
      ]),
    );
    expect(result.map((r) => [r.path, r.status])).toEqual([
      ["texts/gilman-stories/book.txt", "UNCHANGED"],
      ["texts/understanding-music/mozart.txt", "CHANGED"],
      ["texts/grove-1900/mozart.txt", "NEW"],
    ]);
  });

  it("un artículo que no está en Wikisource es un fallo, no un texto vacío", async () => {
    const http = new FakeHttp();
    http.wikisourceMissing = true;
    await expect(fetchLibrary(index, http, new Map())).rejects.toThrow("Wikisource");
  });
});
