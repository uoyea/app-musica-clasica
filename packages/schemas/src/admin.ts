import { z } from "zod";
import { PageNumberSchema, paginated } from "./pagination.js";
import { EffectiveRoleSchema, STORED_ROLES } from "./users.js";

/** La búsqueda de usuarios admite hasta 100 caracteres (F-18). */
export const MAX_USER_SEARCH_LENGTH = 100;

const StoredRoleSchema = z.enum(STORED_ROLES);

/** Id de un recurso en la dirección del endpoint. */
export const IdParamSchema = z.strictObject({ id: z.uuid() });
export type IdParam = z.infer<typeof IdParamSchema>;

/**
 * Cifras del Resumen. Solo recuentos: nunca el diario, las notas ni las valoraciones de nadie.
 * `works` es null hasta que existan las fichas (F-22 y F-03), y la web muestra «Aún no hay fichas».
 */
export const AdminStatsSchema = z.object({
  users: z.object({
    total: z.number().int().min(0),
    pendingOnboarding: z.number().int().min(0),
  }),
  /** Cuentas creadas en los últimos 7 días. */
  newThisWeek: z.number().int().min(0),
  /** Usuarios que han usado la app en los últimos 30 días. */
  activeLast30Days: z.number().int().min(0),
  admins: z.number().int().min(0),
  /** Logs de error de las últimas 24 horas. */
  recentErrors: z.number().int().min(0),
  works: z
    .object({
      generated: z.number().int().min(0),
      unreviewed: z.number().int().min(0),
    })
    .nullable(),
});
export type AdminStats = z.infer<typeof AdminStatsSchema>;

/**
 * Filtros de la lista de usuarios. El rol solo admite los que se guardan: `SUPERADMIN` no aparece en
 * ningún esquema de entrada (F-01).
 */
export const AdminUsersQuerySchema = z.strictObject({
  q: z.string().trim().max(MAX_USER_SEARCH_LENGTH).optional(),
  role: StoredRoleSchema.optional(),
  page: PageNumberSchema,
});
export type AdminUsersQuery = z.infer<typeof AdminUsersQuerySchema>;

export const AdminUserSchema = z.object({
  id: z.uuid(),
  email: z.string(),
  displayName: z.string(),
  avatarUrl: z.string().nullable(),
  role: EffectiveRoleSchema,
  createdAt: z.iso.datetime(),
  /** La última renovación de su sesión. */
  lastUsedAt: z.iso.datetime().nullable(),
  onboardingPending: z.boolean(),
});
export type AdminUser = z.infer<typeof AdminUserSchema>;

export const AdminUserListSchema = paginated(AdminUserSchema);
export type AdminUserList = z.infer<typeof AdminUserListSchema>;

/** Solo `LISTENER` o `ADMIN`: un `SUPERADMIN` en la petición es `VALIDATION_ERROR`. */
export const UpdateUserRoleSchema = z.strictObject({ role: StoredRoleSchema });
export type UpdateUserRole = z.infer<typeof UpdateUserRoleSchema>;

export const RoleChangesQuerySchema = z.strictObject({ page: PageNumberSchema });
export type RoleChangesQuery = z.infer<typeof RoleChangesQuerySchema>;

/** Una cuenta en el historial. null si se borró: la web muestra «Usuario eliminado». */
const RoleChangePersonSchema = z
  .object({ id: z.uuid(), displayName: z.string(), avatarUrl: z.string().nullable() })
  .nullable();

export const RoleChangeSchema = z.object({
  id: z.uuid(),
  createdAt: z.iso.datetime(),
  user: RoleChangePersonSchema,
  changedBy: RoleChangePersonSchema,
  fromRole: StoredRoleSchema,
  toRole: StoredRoleSchema,
});
export type RoleChange = z.infer<typeof RoleChangeSchema>;

export const RoleChangeListSchema = paginated(RoleChangeSchema);
export type RoleChangeList = z.infer<typeof RoleChangeListSchema>;
