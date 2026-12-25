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
