import { z } from "zod";

/**
 * Cabecera que exigen los endpoints que actúan con la cookie de sesión. Otra web no puede
 * enviarla sin permiso CORS, y la API no da ese permiso a nadie.
 */
export const CSRF_HEADER = "x-csrf-protection";
export const CSRF_HEADER_VALUE = "1";

/** Cookie con el idioma elegido en el navegador. No es secreta: la leen la web y la API. */
export const LOCALE_COOKIE = "locale";

/**
 * Cookie sin datos que solo dice «aquí hay una sesión». Evita que la web pida renovar la sesión
 * de quien no la tiene. No da acceso a nada: lo da la cookie HttpOnly del token de refresco.
 */
export const SESSION_HINT_COOKIE = "has_session";

export const AccessTokenSchema = z.object({
  accessToken: z.string().min(1),
  /** Segundos de validez. */
  expiresIn: z.number().int().positive(),
});
export type AccessToken = z.infer<typeof AccessTokenSchema>;

/** Motivos por los que Google devuelve al usuario sin sesión. Van en `?error=` de la página de acceso. */
export const SIGN_IN_ERRORS = ["EMAIL_NOT_VERIFIED", "AUTH_PROVIDER_FAILED"] as const;
export const SignInErrorSchema = z.enum(SIGN_IN_ERRORS);
export type SignInError = z.infer<typeof SignInErrorSchema>;
