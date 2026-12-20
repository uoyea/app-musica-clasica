import { z } from "zod";

export const LOCALES = ["es", "ca"] as const;
export const DEFAULT_LOCALE = "es";

export const LocaleSchema = z.enum(LOCALES);
export type Locale = z.infer<typeof LocaleSchema>;
