import { existsSync } from "node:fs";
import { mkdir, rename, rm, writeFile } from "node:fs/promises";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";

/** La raíz del repositorio: la carpeta que tiene pnpm-workspace.yaml, subiendo desde aquí. */
export function findRepoRoot(from: string = fileURLToPath(import.meta.url)): string {
  let dir = dirname(from);
  while (!existsSync(join(dir, "pnpm-workspace.yaml"))) {
    const parent = dirname(dir);
    if (parent === dir) throw new Error("No se encuentra la raíz del repositorio");
    dir = parent;
  }
  return dir;
}

/** Dónde vive cada archivo del catálogo dentro del repositorio. */
export function catalogPaths(root: string = findRepoRoot()) {
  const base = join(root, "data", "catalog");
  return {
    base,
    /** La lista revisada de compositores de Open Opus con su elemento de Wikidata. */
    composerMatches: join(base, "composers-wikidata.json"),
    /** La lista propia: compositores que no están en Open Opus. */
    extraComposers: join(base, "extra-composers.json"),
    /** Las decisiones sobre retratos: aprobar, cambiar o quitar. */
    portraitDecisions: join(base, "portraits.json"),
    /** La copia: la crea catalog:refresh y la lee catalog:import. */
    copy: join(base, "copy"),
  };
}
export type CatalogPaths = ReturnType<typeof catalogPaths>;

/** JSON con 2 espacios y salto de línea final, para que los cambios se lean bien en git. */
export function toJsonFile(value: unknown): string {
  return `${JSON.stringify(value, null, 2)}\n`;
}

/** Escribe primero en un archivo temporal y lo cambia de nombre: nunca queda uno a medias. */
export async function writeFileAtomic(path: string, content: string | Uint8Array): Promise<void> {
  await mkdir(dirname(path), { recursive: true });
  const temporary = `${path}.${process.pid}.tmp`;
  try {
    await writeFile(temporary, content);
    await rename(temporary, path);
  } catch (error) {
    await rm(temporary, { force: true });
    throw error;
  }
}
