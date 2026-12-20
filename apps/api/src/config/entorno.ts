import { z } from "zod";

const EntornoSchema = z.object({
  DATABASE_URL: z.url({ protocol: /^postgres(ql)?$/ }),
  API_PORT: z.coerce.number().int().min(1).max(65535).default(3001),
});
export type Entorno = z.infer<typeof EntornoSchema>;

/** La API no arranca si falta una variable o no es válida. */
export function validarEntorno(entorno: Record<string, unknown>): Entorno {
  const resultado = EntornoSchema.safeParse(entorno);
  if (!resultado.success) {
    throw new Error(`Variables de entorno no válidas:\n${z.prettifyError(resultado.error)}`);
  }
  return resultado.data;
}
