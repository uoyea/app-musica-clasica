import { z } from "zod";

/** Tamaño de página de todas las listas paginadas. */
export const PAGE_SIZE = 50;
/** Más allá no hay datos razonables y evita desplazamientos enormes en la base de datos. */
export const MAX_PAGE = 10_000;

/** `?page=` llega como texto en la dirección: se convierte a número. Empieza en 1. */
export const PageNumberSchema = z.coerce.number().int().min(1).max(MAX_PAGE).default(1);

/** Respuesta de una lista paginada. */
export function paginated<T extends z.ZodType>(item: T) {
  return z.object({
    items: z.array(item),
    page: z.number().int().min(1),
    pageSize: z.literal(PAGE_SIZE),
    total: z.number().int().min(0),
  });
}
