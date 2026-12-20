import type { Locale } from "@music/schemas";

/** Nombre provisional: está por decidir. Se cambia solo aquí (y en los logos de public). */
export const APP_NAME: Record<Locale, string> = {
  es: "Notas al Programa",
  ca: "Notes al Programa",
};
export const APP_SHORT_NAME = "Notas";

/** Colores de la paleta aprobada que se usan fuera del CSS (ver globals.css). */
export const COLORS = { paper: "#F5EFE3", ink: "#1C1B22", burgundy: "#8A1E2C" } as const;
