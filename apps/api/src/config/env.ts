import { MAX_EMAIL_LENGTH } from "@music/schemas";
import { z } from "zod";

const LOCAL_HOSTS = ["localhost", "127.0.0.1"];
const GOOGLE_CALLBACK_PATH = "/api/auth/google/callback";

/** Zod ejecuta todas las comprobaciones, también con una dirección mal escrita. */
const checkUrl = (check: (url: URL) => boolean) => (value: string) =>
  URL.canParse(value) && check(new URL(value));
const isLocal = (url: URL) => LOCAL_HOSTS.includes(url.hostname);

const secret = z.string().min(32, "Debe tener al menos 32 caracteres aleatorios");

/** Solo para el Google falso de los tests: en este equipo o nada. */
const localUrl = z.preprocess(
  (value) => (value === "" ? undefined : value),
  z
    .url({ protocol: /^http$/ })
    .refine(checkUrl(isLocal), "Solo admite este equipo")
    .optional(),
);

const EnvSchema = z.object({
  DATABASE_URL: z.url({ protocol: /^postgres(ql)?$/ }),
  API_PORT: z.coerce.number().int().min(1).max(65535).default(3001),
  /** Quien entra con este correo es el SuperAdmin. Sin él, la API no arranca. */
  SUPERADMIN_EMAIL: z.string().trim().toLowerCase().max(MAX_EMAIL_LENGTH).pipe(z.email()),
  GOOGLE_CLIENT_ID: z.string().min(1),
  GOOGLE_CLIENT_SECRET: z.string().min(1),
  /** Dirección pública de vuelta. De ella salen también la de la web y si las cookies son `Secure`. */
  GOOGLE_CALLBACK_URL: z
    .url({ protocol: /^https?$/ })
    .refine(
      checkUrl((url) => url.pathname === GOOGLE_CALLBACK_PATH),
      `Debe terminar en ${GOOGLE_CALLBACK_PATH}`,
    )
    .refine(
      checkUrl((url) => url.protocol === "https:" || isLocal(url)),
      "Fuera de este equipo debe ser https",
    ),
  JWT_ACCESS_SECRET: secret,
  COOKIE_SECRET: secret,
  /** Proxies de confianza delante de la API. Sin contarlos bien, el límite por IP no funciona. */
  TRUST_PROXY: z.coerce.number().int().min(0).max(5).default(0),
  /** Qué sale por la consola. A `app_logs` va siempre lo que dice F-18, sea cual sea. */
  LOG_LEVEL: z.enum(["debug", "info", "warn", "error", "silent"]).default("info"),
  GOOGLE_AUTHORIZATION_URL: localUrl,
  GOOGLE_TOKEN_URL: localUrl,
  GOOGLE_USERINFO_URL: localUrl,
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
