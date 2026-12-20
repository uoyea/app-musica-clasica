import { z } from "zod";

const ConfiguracionSchema = z.object({
  API_URL: z.url(),
  OLLAMA_URL: z.url(),
});
export type Configuracion = z.infer<typeof ConfiguracionSchema>;

export function leerConfiguracion(entorno: Record<string, string | undefined>): Configuracion {
  const resultado = ConfiguracionSchema.safeParse(entorno);
  if (!resultado.success) {
    throw new Error(`Configuración no válida:\n${z.prettifyError(resultado.error)}`);
  }
  return resultado.data;
}
