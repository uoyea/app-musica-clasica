import type { WorkDetail } from "@music/schemas";
import { describe, expect, it } from "vitest";
import { formatFactDate, formatYears, sheetDescription, sheetIndexing } from "./work-sheet";

const ID = "01890a5d-ac96-774b-bcce-b302099a8057";

function detail(
  sheet: WorkDetail["sheet"],
  status: WorkDetail["sheetStatus"] = "READY",
): WorkDetail {
  return {
    code: "abc12",
    title: "Sinfonía n.º 5",
    originalTitle: null,
    composer: { code: "cmp01", name: "Ludwig van Beethoven", slug: "ludwig-van-beethoven" },
    genre: "ORCHESTRAL",
    isFeatured: true,
    hasSheet: status === "READY",
    slugs: { es: "beethoven-sinfonia-n-5", ca: "beethoven-simfonia-num-5" },
    subtitle: null,
    sheetStatus: status,
    facts: [],
    movements: [],
    sources: [],
    sheet,
  } as WorkDetail;
}

const about = (text: string) => ({
  parts: [
    {
      part: "ORIGIN" as const,
      paragraphs: [{ claims: [{ text, citations: [{ sourceId: ID, section: "Estreno" }] }] }],
      deeper: [],
    },
  ],
});
const sheet = (locale: "es" | "ca") => ({
  locale,
  about: about(
    locale === "es" ? "Se estrenó en Viena en 1808." : "Es va estrenar a Viena el 1808.",
  ),
  overview: null,
  lowInformation: false,
});

describe("qué versión de la ficha se indexa", () => {
  it("con traducción, las dos, enlazadas entre sí y con el castellano por defecto", () => {
    const result = sheetIndexing({ es: detail(sheet("es")), ca: detail(sheet("ca")) });
    expect(result).toEqual({
      es: true,
      ca: true,
      languages: {
        es: "/es/obra/beethoven-sinfonia-n-5-abc12",
        ca: "/ca/obra/beethoven-simfonia-num-5-abc12",
        "x-default": "/es/obra/beethoven-sinfonia-n-5-abc12",
      },
    });
  });

  it("sin traducción, solo el castellano, y no enlaza la catalana", () => {
    // En catalán la API devuelve la ficha en castellano.
    const result = sheetIndexing({ es: detail(sheet("es")), ca: detail(sheet("es")) });
    expect(result).toEqual({
      es: true,
      ca: false,
      languages: {
        es: "/es/obra/beethoven-sinfonia-n-5-abc12",
        "x-default": "/es/obra/beethoven-sinfonia-n-5-abc12",
      },
    });
  });

  it("sin ficha o pendiente, ninguna", () => {
    for (const status of ["NONE", "PENDING"] as const) {
      expect(sheetIndexing({ es: detail(null, status), ca: detail(null, status) })).toEqual({
        es: false,
        ca: false,
        languages: {},
      });
    }
  });
});

describe("descripción para los buscadores", () => {
  it("lleva el título, el compositor y la primera afirmación de «La obra»", () => {
    expect(sheetDescription(detail(sheet("es")), "de {composer}")).toBe(
      "Sinfonía n.º 5, de Ludwig van Beethoven. Se estrenó en Viena en 1808.",
    );
  });

  it("se corta en 160 caracteres", () => {
    const long = detail({ ...sheet("es"), about: about("a ".repeat(200).trim()) });
    const description = sheetDescription(long, "de {composer}")!;
    expect(description.length).toBeLessThanOrEqual(160);
    expect(description.endsWith("…")).toBe(true);
  });

  it("sin «La obra», no hay descripción", () => {
    expect(sheetDescription(detail(null, "NONE"), "de {composer}")).toBeUndefined();
  });
});

describe("formato de los datos", () => {
  it("años sin separador de miles, y un intervalo si son dos", () => {
    expect(formatYears({ from: 1804, to: 1808 }, "es")).toBe("1804–1808");
    expect(formatYears({ from: 1808, to: null }, "es")).toBe("1808");
    expect(formatYears({ from: 1808, to: 1808 }, "ca")).toBe("1808");
  });

  it("una fecha con la precisión que dé la fuente", () => {
    expect(formatFactDate("1808", "es")).toBe("1808");
    expect(formatFactDate("1808-12", "es")).toBe("diciembre de 1808");
    expect(formatFactDate("1808-12-22", "es")).toBe("22 de diciembre de 1808");
    expect(formatFactDate("1808-12-22", "ca")).toBe("22 de desembre del 1808");
  });
});
