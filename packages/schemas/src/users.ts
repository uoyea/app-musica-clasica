import { z } from "zod";
import { LocaleSchema } from "./locale.js";
import { GenerationStatusSchema, NoticeTypeSchema } from "./sheets.js";

export const LEVELS = ["BEGINNER", "INTERMEDIATE", "EXPERT"] as const;
export const LevelSchema = z.enum(LEVELS);
export type Level = z.infer<typeof LevelSchema>;

/** Los que se guardan en la base de datos. */
export const STORED_ROLES = ["LISTENER", "ADMIN"] as const;
/**
 * Rol efectivo, solo de salida. `SUPERADMIN` sale de la configuración del servidor y no aparece en
 * ningún esquema de entrada. De menos a más permisos.
 */
export const EFFECTIVE_ROLES = [...STORED_ROLES, "SUPERADMIN"] as const;
export const EffectiveRoleSchema = z.enum(EFFECTIVE_ROLES);
export type EffectiveRole = z.infer<typeof EffectiveRoleSchema>;

export const MAX_EMAIL_LENGTH = 320;

export const MeSchema = z.object({
  email: z.string(),
  displayName: z.string(),
  avatarUrl: z.string().nullable(),
  role: EffectiveRoleSchema,
  locale: LocaleSchema,
  level: LevelSchema,
  /** Falta aceptar los textos: solo puede hacer lo mismo que un visitante. */
  onboardingPending: z.boolean(),
});
export type Me = z.infer<typeof MeSchema>;

export const OnboardingSchema = z.strictObject({
  legalAccepted: z.literal(true),
  locale: LocaleSchema.optional(),
  level: LevelSchema.optional(),
});
export type Onboarding = z.infer<typeof OnboardingSchema>;

export const UpdateMeSchema = z
  .strictObject({ locale: LocaleSchema.optional(), level: LevelSchema.optional() })
  .refine((changes) => changes.locale !== undefined || changes.level !== undefined);
export type UpdateMe = z.infer<typeof UpdateMeSchema>;

export const DeleteAccountSchema = z.strictObject({
  email: z.string().trim().min(1).max(MAX_EMAIL_LENGTH),
});
export type DeleteAccount = z.infer<typeof DeleteAccountSchema>;

/** Todo lo que se guarda de una persona, sin tokens ni hashes. Cada funcionalidad añade lo suyo. */
export const AccountExportSchema = z.object({
  exportedAt: z.iso.datetime(),
  account: z.object({
    id: z.uuid(),
    googleSubject: z.string(),
    email: z.string(),
    displayName: z.string(),
    avatarUrl: z.string().nullable(),
    role: z.enum(STORED_ROLES),
    locale: LocaleSchema,
    level: LevelSchema,
    legalAcceptedAt: z.iso.datetime().nullable(),
    legalVersion: z.string().nullable(),
    createdAt: z.iso.datetime(),
    lastLoginAt: z.iso.datetime(),
  }),
  sessions: z.array(
    z.object({
      userAgent: z.string().nullable(),
      signedInAt: z.iso.datetime(),
      lastUsedAt: z.iso.datetime(),
      expiresAt: z.iso.datetime(),
      closedAt: z.iso.datetime().nullable(),
    }),
  ),
  /** Las fichas que ha pedido (F-03 y F-22). */
  sheetRequests: z.array(
    z.object({
      workCode: z.string(),
      workTitle: z.string(),
      requestedAt: z.iso.datetime(),
      status: GenerationStatusSchema,
    }),
  ),
  notices: z.array(
    z.object({
      type: NoticeTypeSchema,
      workCode: z.string(),
      createdAt: z.iso.datetime(),
      readAt: z.iso.datetime().nullable(),
    }),
  ),
});
export type AccountExport = z.infer<typeof AccountExportSchema>;
