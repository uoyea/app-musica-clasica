import type { LlmKind, LlmRequest } from "@music/ai";
import type { z } from "zod";
import type { FoundFragment } from "./sources.service.js";

/**
 * Una petición a la IA con fuentes (specs/rag.md, «Seguridad»). El texto de las fuentes lo puede
 * editar cualquiera: va siempre en el bloque de datos, como JSON, y nunca en las instrucciones.
 */
export function sourcedRequest<T>(options: {
  kind: LlmKind;
  instructions: string;
  fragments: readonly FoundFragment[];
  schema: z.ZodType<T>;
  maxOutputTokens: number;
}): LlmRequest<T> {
  const data = {
    fragments: options.fragments.map((fragment) => ({
      id: fragment.id,
      type: fragment.type,
      language: fragment.source.language,
      section: fragment.section,
      text: fragment.text,
    })),
  };
  return {
    kind: options.kind,
    system: options.instructions,
    prompt: JSON.stringify(data),
    schema: options.schema,
    maxOutputTokens: options.maxOutputTokens,
  };
}
