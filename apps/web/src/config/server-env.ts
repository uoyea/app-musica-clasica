import { LegalOwnerEnvSchema } from "@music/schemas";

/**
 * Responsable de la app, para Privacidad y Condiciones. Va en la configuración del servidor porque
 * el repositorio es público. En producción, sin estos datos la web no arranca.
 */
export function readLegalOwner(env: NodeJS.ProcessEnv = process.env): {
  name: string;
  email: string;
} {
  const result = LegalOwnerEnvSchema.safeParse(env);
  if (result.success) {
    return { name: result.data.LEGAL_OWNER_NAME, email: result.data.LEGAL_CONTACT_EMAIL };
  }
  if (env.NODE_ENV === "production") {
    throw new Error("Faltan LEGAL_OWNER_NAME o LEGAL_CONTACT_EMAIL, o no son válidos");
  }
  return { name: "[LEGAL_OWNER_NAME]", email: "[LEGAL_CONTACT_EMAIL]" };
}

const LOCAL_HOSTS = new Set(["localhost", "127.0.0.1"]);

/**
 * La dirección pública de la web, para la dirección canónica y los `hreflang` (F-03). No se saca
 * de la cabecera Host porque la puede falsear quien hace la petición. En producción es https, salvo
 * en este equipo para las pruebas E2E, y es solo el origen: sin ruta.
 */
export function readSiteUrl(env: NodeJS.ProcessEnv = process.env): string {
  const value = env.SITE_URL?.trim();
  if (!value) {
    if (env.NODE_ENV === "production") throw new Error("Falta SITE_URL");
    return "http://localhost:3000";
  }
  let url: URL;
  try {
    url = new URL(value);
  } catch {
    throw new Error("SITE_URL no es una dirección válida");
  }
  const secure =
    url.protocol === "https:" || (url.protocol === "http:" && LOCAL_HOSTS.has(url.hostname));
  if (!secure || url.pathname !== "/" || url.search !== "" || url.hash !== "") {
    throw new Error("SITE_URL debe ser solo el origen, con https");
  }
  return url.origin;
}
