import { existsSync } from "node:fs";
import { mkdtemp, readFile, readdir, rm } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { afterEach, beforeEach, describe, expect, it } from "vitest";
import type { CatalogCopy } from "./catalog.schemas.js";
import { compareItems, readCopy, toCopyFile, writeCopy } from "./copy-store.js";

const copy = (title: string): CatalogCopy => ({
  version: 1,
  downloadedAt: "2026-12-28T10:00:00.000Z",
  composers: [{ openOpusId: "87", name: "Bach" }],
  works: [
    { openOpusId: "1", title },
    { openOpusId: null, wikidataId: "Q2", title: "Otra" },
  ],
});

describe("archivo de la copia", () => {
  it("pone un elemento por línea y se lee igual", () => {
    const text = toCopyFile(copy("Una"));
    expect(text.split("\n")).toContain('{"openOpusId":"1","title":"Una"},');
    expect(JSON.parse(text)).toEqual(copy("Una"));
    expect(JSON.parse(toCopyFile({ ...copy("x"), works: [] }))).toMatchObject({ works: [] });
  });
});

describe("escritura de la copia", () => {
  let dir: string;
  let copyDir: string;
  beforeEach(async () => {
    dir = await mkdtemp(join(tmpdir(), "catalog-copy-"));
    copyDir = join(dir, "copy");
  });
  afterEach(() => rm(dir, { recursive: true, force: true }));

  it("guarda la copia y los retratos, y sustituye la anterior entera", async () => {
    await writeCopy(copyDir, copy("Primera"), new Map([["Q1.png", new Uint8Array([1])]]));
    await writeCopy(copyDir, copy("Segunda"), new Map([["Q2.jpg", new Uint8Array([2])]]));

    expect(await readCopy(copyDir)).toEqual(copy("Segunda"));
    expect(await readdir(join(copyDir, "portraits"))).toEqual(["Q2.jpg"]);
    expect(await readdir(dir)).toEqual(["copy"]);
  });

  it("si falla a mitad, la copia anterior no cambia", async () => {
    await writeCopy(copyDir, copy("Primera"), new Map([["Q1.png", new Uint8Array([1])]]));
    await expect(
      writeCopy(copyDir, copy("Segunda"), new Map([["../fuera.png", new Uint8Array([2])]])),
    ).rejects.toThrow("no válido");

    expect(await readCopy(copyDir)).toEqual(copy("Primera"));
    expect(await readFile(join(copyDir, "portraits", "Q1.png"))).toEqual(Buffer.from([1]));
    expect(existsSync(join(dir, "fuera.png"))).toBe(false);
    expect(await readdir(dir)).toEqual(["copy"]);
  });

  it("sin copia devuelve null, y una copia no válida se rechaza", async () => {
    expect(await readCopy(copyDir)).toBeNull();
    await writeCopy(copyDir, { ...copy("x"), version: 2 } as unknown as CatalogCopy, new Map());
    await expect(readCopy(copyDir)).rejects.toThrow("no es válida");
  });
});

describe("cambios entre copias", () => {
  it("cuenta añadidos, actualizados y sin cambios, y lista los que ya no están", () => {
    const previous = [
      { openOpusId: "1", title: "A" },
      { openOpusId: "2", title: "B" },
      { openOpusId: null, wikidataId: "Q3", title: "C" },
    ];
    const next = [
      { openOpusId: "1", title: "A" },
      { openOpusId: "2", title: "B cambiada" },
      { openOpusId: null, wikidataId: "Q4", title: "D" },
    ];
    expect(compareItems(previous, next)).toEqual({
      added: 1,
      updated: 1,
      unchanged: 1,
      removed: ["wikidata:Q3"],
    });
  });
});
