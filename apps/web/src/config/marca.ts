import type { Idioma } from "@musica/esquemas";

/** Nombre provisional: está por decidir. Se cambia solo aquí (y en los logos de public/iconos). */
export const NOMBRE_APP: Record<Idioma, string> = {
  es: "Notas al Programa",
  ca: "Notes al Programa",
};
export const NOMBRE_CORTO = "Notas";

/** Colores de la paleta aprobada que se usan fuera del CSS (ver globals.css). */
export const COLORES = { papel: "#F5EFE3", tinta: "#1C1B22", granate: "#8A1E2C" } as const;
