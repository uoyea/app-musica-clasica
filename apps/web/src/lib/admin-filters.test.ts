import { describe, expect, it } from "vitest";
import { logDateRange, parseLogFilters, parseUserFilters, toSearch } from "./admin-filters";

const params = (text: string) => new URLSearchParams(text);
const HOUR = 60 * 60 * 1000;
const DAY = 24 * HOUR;

describe("filtros de usuarios", () => {
  it("lee la búsqueda, el rol y la página", () => {
    expect(parseUserFilters(params("q=jose&role=ADMIN&page=3"))).toEqual({
      q: "jose",
      role: "ADMIN",
      page: 3,
    });
  });

  it("ignora lo que no es válido", () => {
    expect(parseUserFilters(params("role=SUPERADMIN&page=-2"))).toEqual({
      q: "",
      role: undefined,
      page: 1,
    });
    expect(parseUserFilters(params(`q=${"a".repeat(150)}`)).q).toHaveLength(100);
  });
});

describe("filtros de logs", () => {
  it("sin nada, son las últimas 24 horas", () => {
    expect(parseLogFilters(params(""))).toEqual({
      level: undefined,
      source: undefined,
      range: "24h",
      from: undefined,
      to: undefined,
      requestId: undefined,
      page: 1,
    });
  });

  it("lee gravedad, origen, intervalo e id de petición", () => {
    const id = "0194b7a0-0000-7000-8000-0000000000aa";
    expect(
      parseLogFilters(params(`level=ERROR&source=WEB&range=7d&requestId=${id}`)),
    ).toMatchObject({ level: "ERROR", source: "WEB", range: "7d", requestId: id });
  });

  it("ignora valores desconocidos y un id que no es un UUID", () => {
    expect(parseLogFilters(params("level=DEBUG&range=1y&requestId=x"))).toMatchObject({
      level: undefined,
      range: "24h",
      requestId: undefined,
    });
  });

  it("las fechas solo cuentan con «Personalizado»", () => {
    expect(parseLogFilters(params("range=7d&from=2026-12-01"))).toMatchObject({ from: undefined });
    expect(parseLogFilters(params("range=custom&from=2026-12-01&to=ayer"))).toMatchObject({
      from: "2026-12-01",
      to: undefined,
    });
  });
});

describe("rango de fechas de los logs", () => {
  const now = new Date("2026-12-25T12:00:00Z");

  it.each([
    ["24h", HOUR * 24],
    ["7d", DAY * 7],
    ["30d", DAY * 30],
    ["all", DAY * 90],
  ] as const)("%s acaba ahora", (range, span) => {
    const { from, to } = logDateRange({ range, page: 1 }, now);
    expect(to).toBe(now.toISOString());
    expect(Date.parse(to) - Date.parse(from)).toBe(span);
  });

  it("«Personalizado» va del inicio del primer día al final del último, en la hora local", () => {
    const { from, to } = logDateRange(
      { range: "custom", from: "2026-12-01", to: "2026-12-03", page: 1 },
      now,
    );
    expect(from).toBe(new Date(2026, 11, 1).toISOString());
    expect(to).toBe(new Date(2026, 11, 3, 23, 59, 59, 999).toISOString());
  });

  it("si las fechas están al revés, las ordena", () => {
    const { from, to } = logDateRange(
      { range: "custom", from: "2026-12-03", to: "2026-12-01", page: 1 },
      now,
    );
    expect(Date.parse(from)).toBeLessThan(Date.parse(to));
    expect(from).toBe(new Date(2026, 11, 1).toISOString());
  });

  it("con solo «desde» en el futuro, el rango sigue en orden", () => {
    const { from, to } = logDateRange({ range: "custom", from: "2027-01-10", page: 1 }, now);
    expect(Date.parse(from)).toBeLessThanOrEqual(Date.parse(to));
  });

  it("«Personalizado» sin fechas cubre todo lo que se guarda", () => {
    const { from, to } = logDateRange({ range: "custom", page: 1 }, now);
    expect(Date.parse(to) - Date.parse(from)).toBe(90 * DAY);
  });
});

describe("toSearch", () => {
  it("quita los vacíos", () => {
    expect(toSearch({ q: "", role: undefined, page: 2 })).toBe("?page=2");
    expect(toSearch({})).toBe("");
  });
});
