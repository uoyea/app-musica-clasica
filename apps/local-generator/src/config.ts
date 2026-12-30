import { isLocalUrl } from "@music/ai";
import { z } from "zod";

/** HTTPS, salvo en el propio PC (F-22): el token no viaja nunca sin cifrar por la red. */
const secureOrLocal = (value: string) => value.startsWith("https://") || isLocalUrl(value);

/** El nombre del modelo en Ollama, como lo muestra `ollama list`. */
const ModelSchema = z
  .string({ error: "falta: el nombre de un modelo de Ollama, por ejemplo gemma4:12b" })
  .trim()
  .min(1, "falta: el nombre de un modelo de Ollama, por ejemplo gemma4:12b")
  .max(100, "no es un nombre de modelo: tiene más de 100 caracteres");

const EnvSchema = z
  .object({
    API_URL: z.url().refine(secureOrLocal, "tiene que usar HTTPS, salvo en localhost"),
    OLLAMA_URL: z
      .url()
      .refine(isLocalUrl, "tiene que ser de localhost: Ollama no se usa por la red"),
    // El mensaje no repite el valor: el token nunca sale en la consola.
    GENERATOR_TOKEN: z
      .string({ error: "falta: créalo en el panel, en «Lotes»" })
      .regex(/^gen_[\w-]{43}$/, { error: "no tiene el formato de un token del generador" }),
    GENERATOR_WRITER_MODEL: ModelSchema,
    GENERATOR_REVIEWER_MODEL: ModelSchema,
    // Vacía cuenta como no puesta: traduce el modelo de redactar.
    GENERATOR_TRANSLATOR_MODEL: z.preprocess(
      (value) => (value === "" ? undefined : value),
      ModelSchema.optional(),
    ),
  })
  .refine((env) => env.GENERATOR_WRITER_MODEL !== env.GENERATOR_REVIEWER_MODEL, {
    path: ["GENERATOR_REVIEWER_MODEL"],
    error: "tiene que ser distinto del de redactar (F-22)",
  });

export interface Config {
  apiUrl: string;
  ollamaUrl: string;
  token: string;
  models: { writer: string; reviewer: string; translator: string };
}

/** Lee y valida la configuración del `.env`. Si falla, dice qué variable y por qué. */
export function loadConfig(env: Record<string, string | undefined>): Config {
  const result = EnvSchema.safeParse(env);
  if (!result.success) {
    const problems = result.error.issues.map(
      (issue) => `- ${issue.path.join(".") || "configuración"}: ${issue.message}`,
    );
    throw new Error(`Configuración no válida:\n${problems.join("\n")}`);
  }
  const data = result.data;
  return {
    apiUrl: data.API_URL.replace(/\/+$/, ""),
    ollamaUrl: data.OLLAMA_URL,
    token: data.GENERATOR_TOKEN,
    models: {
      writer: data.GENERATOR_WRITER_MODEL,
      reviewer: data.GENERATOR_REVIEWER_MODEL,
      translator: data.GENERATOR_TRANSLATOR_MODEL ?? data.GENERATOR_WRITER_MODEL,
    },
  };
}
