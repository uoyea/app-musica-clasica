import { z } from "zod";

/**
 * Versión de los textos de Privacidad y Condiciones. Se cambia, junto con la fecha, cada vez que
 * una funcionalidad los modifica. Es la que se guarda al aceptarlos.
 */
export const LEGAL_VERSION = "1.0";
export const LEGAL_DATE = "2026-12-24";

/** Responsable de la app. Va en la configuración del servidor, nunca en el repositorio. */
export const LegalOwnerEnvSchema = z.object({
  LEGAL_OWNER_NAME: z.string().trim().min(1),
  LEGAL_CONTACT_EMAIL: z.string().trim().pipe(z.email()),
});
