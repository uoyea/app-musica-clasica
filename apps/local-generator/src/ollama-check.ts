import { z } from "zod";

const TagsSchema = z.object({ models: z.array(z.object({ name: z.string() })) });

/** En Ollama, un modelo sin etiqueta es el de `:latest`. */
const normalize = (model: string) => (model.includes(":") ? model : `${model}:latest`);

/**
 * Antes de cada sesión (F-22): Ollama responde y tiene los modelos descargados. Devuelve qué falta,
 * explicado; vacío si está todo.
 */
export async function checkOllama(
  url: string,
  models: readonly string[],
  fetchImpl: typeof fetch = fetch,
): Promise<string[]> {
  let names: Set<string>;
  try {
    const response = await fetchImpl(new URL("/api/tags", url), {
      signal: AbortSignal.timeout(10_000),
    });
    names = new Set(
      TagsSchema.parse(await response.json()).models.map((model) => normalize(model.name)),
    );
  } catch {
    return [`Ollama no responde en ${url}. Ábrelo desde el menú Inicio y vuelve a lanzarlo.`];
  }
  return [...new Set(models)]
    .filter((model) => !names.has(normalize(model)))
    .map((model) => `Falta el modelo ${model}. Descárgalo con: ollama pull ${model}`);
}
