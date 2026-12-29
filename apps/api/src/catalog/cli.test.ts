import { mkdtemp, readFile, readdir, rm, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { afterEach, beforeEach, describe, expect, it } from "vitest";
import { z } from "zod";
import { catalogPaths, findRepoRoot, toJsonFile, writeFileAtomic } from "./catalog-files.js";
import { networkContact, readJsonFile } from "./cli.js";

describe("ayudas de los comandos del catálogo", () => {
  let dir: string;
  beforeEach(async () => {
    dir = await mkdtemp(join(tmpdir(), "catalogo-"));
  });
  afterEach(() => rm(dir, { recursive: true, force: true }));

  it("encuentra la raíz del repositorio y pone los datos en data/catalog", () => {
    const root = findRepoRoot();
    expect(catalogPaths(root).composerMatches).toBe(
      join(root, "data", "catalog", "composers-wikidata.json"),
    );
  });

  it("sin pnpm-workspace.yaml por encima, da un error claro", () => {
    expect(() => findRepoRoot(join(dir, "a", "b.js"))).toThrow("raíz del repositorio");
  });

  it("escribe el JSON con 2 espacios y salto de línea final, sin dejar temporales", async () => {
    const path = join(dir, "sub", "lista.json");
    await writeFileAtomic(path, toJsonFile([{ a: 1 }]));
    expect(await readFile(path, "utf8")).toBe('[\n  {\n    "a": 1\n  }\n]\n');
    expect(await readdir(join(dir, "sub"))).toEqual(["lista.json"]);
  });

  it("EXTERNAL_API_CONTACT: lo devuelve si es válido y, si no, explica qué falta", () => {
    expect(networkContact({ EXTERNAL_API_CONTACT: "https://example.test" })).toBe(
      "https://example.test",
    );
    expect(() => networkContact({})).toThrow("Falta EXTERNAL_API_CONTACT");
    expect(() => networkContact({ EXTERNAL_API_CONTACT: "http://example.test" })).toThrow(
      "EXTERNAL_API_CONTACT",
    );
  });

  it("lee un archivo validándolo; si no existe, devuelve el valor por defecto", async () => {
    const schema = z.array(z.number());
    const path = join(dir, "numeros.json");
    expect(await readJsonFile(path, schema, [])).toEqual([]);
    await writeFile(path, "[1, 2]");
    expect(await readJsonFile(path, schema, [])).toEqual([1, 2]);
    await writeFile(path, '["x"]');
    await expect(readJsonFile(path, schema, [])).rejects.toThrow("no es válido");
  });
});
