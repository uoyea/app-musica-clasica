import { z } from "zod";

const EnvSchema = z.object({
  DATABASE_URL: z.url({ protocol: /^postgres(ql)?$/ }),
  API_PORT: z.coerce.number().int().min(1).max(65535).default(3001),
});
export type Env = z.infer<typeof EnvSchema>;

/** La API no arranca si falta una variable o no es válida. */
export function validateEnv(env: Record<string, unknown>): Env {
  const result = EnvSchema.safeParse(env);
  if (!result.success) {
    throw new Error(`Variables de entorno no válidas:\n${z.prettifyError(result.error)}`);
  }
  return result.data;
}
