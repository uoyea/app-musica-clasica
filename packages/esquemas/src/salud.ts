import { z } from "zod";

export const SaludSchema = z.object({
  estado: z.enum(["ok", "error"]),
  baseDeDatos: z.enum(["ok", "error"]),
});
export type Salud = z.infer<typeof SaludSchema>;
