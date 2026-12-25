import { CLIENT_LOG_LIMITS, type ClientLog } from "@music/schemas";

/** Una página que falla en bucle no debe llenar la tabla ni agotar el límite de la API. */
const MAX_PER_PAGE_LOAD = 5;

let sent = 0;
const seen = new Set<string>();

/** Lo que se envía de un error, recortado a los límites que acepta la API. */
export function toClientLog(error: unknown, context: string, path: string): ClientLog {
  const message =
    error instanceof Error
      ? `${error.name}: ${error.message}`
      : typeof error === "string"
        ? error
        : "Error desconocido";
  const stack = error instanceof Error ? error.stack : undefined;
  return {
    message: message.trim().slice(0, CLIENT_LOG_LIMITS.message) || "Error desconocido",
    stack: stack?.slice(0, CLIENT_LOG_LIMITS.stack),
    // Sin `?` ni `#`: ahí suelen ir códigos y datos de la persona.
    path: (path.split(/[?#]/, 1)[0] || "/").slice(0, CLIENT_LOG_LIMITS.path),
    context: context.slice(0, CLIENT_LOG_LIMITS.context),
  };
}

/** Envía el error a la API sin esperar respuesta. Si no puede, no insiste. */
export function reportClientError(error: unknown, context: string): void {
  const log = toClientLog(error, context, window.location.pathname);
  const key = `${log.message}\n${log.path}`;
  if (sent >= MAX_PER_PAGE_LOAD || seen.has(key)) return;
  sent += 1;
  seen.add(key);
  void fetch("/api/logs/client", {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify(log),
    keepalive: true,
  }).catch(() => undefined);
}
