import { z } from "zod";

export const IDIOMAS = ["es", "ca"] as const;
export const IDIOMA_POR_DEFECTO = "es";

export const IdiomaSchema = z.enum(IDIOMAS);
export type Idioma = z.infer<typeof IdiomaSchema>;
