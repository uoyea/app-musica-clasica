const MASK = "***";

/** En orden: las credenciales de una URL antes que los correos, que se les parecen. */
const RULES: [RegExp, string][] = [
  // postgresql://usuario:contraseña@servidor
  [/:\/\/[^\s/:@]+:[^\s/@]+@/g, `://${MASK}@`],
  // JWT: tres partes en base64url, la primera empieza por {"
  [/\beyJ[\w-]*\.[\w-]+\.[\w-]+/g, MASK],
  [/\b(Bearer)\s+[^\s"']+/gi, `$1 ${MASK}`],
  // refresh_token=…, password=…, cookie=…
  [/\b([\w-]*(?:token|secret|password|passwd|cookie|session)[\w-]*)=[^\s;&"']+/gi, `$1=${MASK}`],
  // El dominio termina en letras: así no se confunde con `paquete@1.2.3` en las trazas.
  [/[\w.+-]+@[\w-]+(?:\.[\w-]+)*\.[a-z]{2,}(?![\w-])/gi, MASK],
  // Tokens de refresco (43), hashes (64) y claves largas. Los UUID (36) no llegan.
  [/(?<![\w-])[\w-]{40,}(?![\w-])/g, MASK],
];

/**
 * Tapa correos, tokens y contraseñas de un texto antes de guardarlo o escribirlo en la consola.
 * Los ids internos se quedan: sin la base de datos no llevan a ninguna persona.
 */
export function redactSecrets(text: string): string {
  return RULES.reduce(
    (result, [pattern, replacement]) => result.replace(pattern, replacement),
    text,
  );
}

/** La ruta sin lo que va tras `?` o `#`, donde suelen ir códigos y datos de la persona. */
export function stripQuery(path: string): string {
  return path.split(/[?#]/, 1)[0] || "/";
}
