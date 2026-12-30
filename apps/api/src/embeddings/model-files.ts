import { createHash } from "node:crypto";
import { createReadStream, createWriteStream, existsSync } from "node:fs";
import { mkdir, rename, rm } from "node:fs/promises";
import { dirname, join } from "node:path";
import { Readable, Transform } from "node:stream";
import { pipeline } from "node:stream/promises";

/**
 * Los archivos del modelo de embeddings (specs/rag.md, «Embeddings»). `pnpm models:fetch` los
 * descarga en una versión fija y comprueba la huella de cada uno. La app nunca los descarga
 * mientras funciona.
 */

export interface ModelManifest {
  /** El repositorio en Hugging Face. */
  repo: string;
  /** El commit exacto: una versión fija. */
  revision: string;
  files: readonly { path: string; sha256: string }[];
}

/** El modelo oficial de intfloat, licencia MIT, sin cuantizar (decidido con el autor el 2026-12-29). */
export const EMBEDDING_MODEL: ModelManifest = {
  repo: "intfloat/multilingual-e5-small",
  revision: "614241f622f53c4eeff9890bdc4f31cfecc418b3",
  files: [
    {
      path: "config.json",
      sha256: "69137736cab8b8903a07fe8afaafdda25aac55415a12a55d1bffa9f581abf959",
    },
    {
      path: "tokenizer.json",
      sha256: "0b44a9d7b51c3c62626640cda0e2c2f70fdacdc25bbbd68038369d14ebdf4c39",
    },
    {
      path: "tokenizer_config.json",
      sha256: "a1d6bc8734a6f635dc158508bef000f8e2e5a759c7d92f984b2c86e5ff53425b",
    },
    {
      path: "onnx/model.onnx",
      sha256: "ca456c06b3a9505ddfd9131408916dd79290368331e7d76bb621f1cba6bc8665",
    },
  ],
};

/** La carpeta de los modelos, en la raíz del repositorio y fuera de git. */
export function modelsDir(repoRoot: string): string {
  return join(repoRoot, "models");
}

const filePath = (manifest: ModelManifest, dir: string, path: string) =>
  join(dir, ...manifest.repo.split("/"), ...path.split("/"));

export function modelFilesPresent(manifest: ModelManifest, dir: string): boolean {
  return manifest.files.every((file) => existsSync(filePath(manifest, dir, file.path)));
}

async function fileHash(path: string): Promise<string> {
  const hash = createHash("sha256");
  await pipeline(createReadStream(path), hash);
  return hash.digest("hex");
}

export async function fetchModel(
  manifest: ModelManifest,
  dir: string,
  options: { fetch?: typeof fetch; log?: (message: string) => void } = {},
): Promise<void> {
  const fetchImpl = options.fetch ?? fetch;
  for (const file of manifest.files) {
    const target = filePath(manifest, dir, file.path);
    await mkdir(dirname(target), { recursive: true });
    if (existsSync(target) && (await fileHash(target)) === file.sha256) continue;

    options.log?.(`Descargando ${file.path}…`);
    const url = `https://huggingface.co/${manifest.repo}/resolve/${manifest.revision}/${file.path}`;
    const response = await fetchImpl(url);
    if (!response.ok || response.body === null) {
      throw new Error(`No se pudo descargar ${file.path}: HTTP ${response.status}`);
    }

    // Se escribe aparte y solo se deja en su sitio si la huella coincide.
    const partial = `${target}.part`;
    const hash = createHash("sha256");
    const hashing = new Transform({
      transform(chunk: Buffer, _encoding, callback) {
        hash.update(chunk);
        callback(null, chunk);
      },
    });
    try {
      await pipeline(
        Readable.fromWeb(response.body as import("node:stream/web").ReadableStream),
        hashing,
        createWriteStream(partial),
      );
      const digest = hash.digest("hex");
      if (digest !== file.sha256) {
        throw new Error(`${file.path} no coincide con su huella SHA-256: se rechaza`);
      }
      await rename(partial, target);
    } finally {
      await rm(partial, { force: true });
    }
  }
}
