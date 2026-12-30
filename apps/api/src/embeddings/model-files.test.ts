import { createHash } from "node:crypto";
import { existsSync, mkdtempSync, readFileSync, readdirSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import {
  EMBEDDING_MODEL,
  type ModelManifest,
  fetchModel,
  modelFilesPresent,
} from "./model-files.js";

const sha256 = (text: string) => createHash("sha256").update(text).digest("hex");
const MANIFEST: ModelManifest = {
  repo: "autor/modelo",
  revision: "0123456789abcdef0123456789abcdef01234567",
  files: [
    { path: "config.json", sha256: sha256("{}") },
    { path: "onnx/model.onnx", sha256: sha256("pesos") },
  ],
};
const CONTENT: Record<string, string> = { "config.json": "{}", "onnx/model.onnx": "pesos" };

function fakeFetch(content: Record<string, string> = CONTENT) {
  return vi.fn<typeof fetch>(async (input) => {
    const url = String(input);
    const path = url.split(`/resolve/${MANIFEST.revision}/`)[1] ?? "";
    const body = content[path];
    return body === undefined ? new Response("no", { status: 404 }) : new Response(body);
  });
}

describe("fetchModel", () => {
  let dir: string;
  beforeEach(() => {
    dir = mkdtempSync(join(tmpdir(), "modelo-"));
  });
  afterEach(() => rmSync(dir, { recursive: true, force: true }));

  it("descarga cada archivo de la versión fija por HTTPS y comprueba su huella", async () => {
    const fetchMock = fakeFetch();
    await fetchModel(MANIFEST, dir, { fetch: fetchMock });

    expect(fetchMock.mock.calls.map(([url]) => String(url))).toEqual([
      `https://huggingface.co/autor/modelo/resolve/${MANIFEST.revision}/config.json`,
      `https://huggingface.co/autor/modelo/resolve/${MANIFEST.revision}/onnx/model.onnx`,
    ]);
    expect(readFileSync(join(dir, "autor/modelo/onnx/model.onnx"), "utf8")).toBe("pesos");
    expect(modelFilesPresent(MANIFEST, dir)).toBe(true);
  });

  it("rechaza un archivo con una huella distinta y no lo deja en la carpeta", async () => {
    await expect(
      fetchModel(MANIFEST, dir, { fetch: fakeFetch({ ...CONTENT, "onnx/model.onnx": "otros" }) }),
    ).rejects.toThrow(/onnx\/model\.onnx.*huella/);

    expect(existsSync(join(dir, "autor/modelo/onnx/model.onnx"))).toBe(false);
    expect(readdirSync(join(dir, "autor/modelo/onnx"))).toEqual([]);
    expect(modelFilesPresent(MANIFEST, dir)).toBe(false);
  });

  it("no vuelve a descargar lo que ya está y es correcto", async () => {
    await fetchModel(MANIFEST, dir, { fetch: fakeFetch() });
    const again = fakeFetch();
    await fetchModel(MANIFEST, dir, { fetch: again });
    expect(again).not.toHaveBeenCalled();
  });

  it("falla si el servidor no lo tiene", async () => {
    await expect(fetchModel(MANIFEST, dir, { fetch: fakeFetch({}) })).rejects.toThrow("404");
  });

  it("el modelo de la app es el oficial de intfloat, en una versión fija y con huellas", () => {
    expect(EMBEDDING_MODEL.repo).toBe("intfloat/multilingual-e5-small");
    expect(EMBEDDING_MODEL.revision).toMatch(/^[0-9a-f]{40}$/);
    expect(EMBEDDING_MODEL.files.map((f) => f.path).sort()).toEqual([
      "config.json",
      "onnx/model.onnx",
      "tokenizer.json",
      "tokenizer_config.json",
    ]);
    for (const file of EMBEDDING_MODEL.files) expect(file.sha256).toMatch(/^[0-9a-f]{64}$/);
  });
});
