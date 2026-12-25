import {
  type AdminStats,
  AdminStatsSchema,
  type AdminUser,
  type AdminUserList,
  AdminUserListSchema,
  AdminUserSchema,
  type LogDetail,
  LogDetailSchema,
  type LogList,
  LogListSchema,
  type RoleChangeList,
  RoleChangeListSchema,
} from "@music/schemas";
import { type LogFilters, type UserFilters, logDateRange, toSearch } from "./admin-filters";
import { apiFetch } from "./session";

/** Pide y comprueba la respuesta: si la API cambia, falla aquí y no en la pantalla. */
async function get<T>(path: string, schema: { parse: (data: unknown) => T }): Promise<T> {
  return schema.parse(await (await apiFetch(path)).json());
}

export const getStats = (): Promise<AdminStats> => get("/api/admin/stats", AdminStatsSchema);

export const listUsers = ({ q, role, page }: UserFilters): Promise<AdminUserList> =>
  get(`/api/admin/users${toSearch({ q: q.trim(), role, page })}`, AdminUserListSchema);

export async function updateRole(id: string, role: "LISTENER" | "ADMIN"): Promise<AdminUser> {
  const response = await apiFetch(`/api/admin/users/${encodeURIComponent(id)}/role`, {
    method: "PUT",
    body: JSON.stringify({ role }),
  });
  return AdminUserSchema.parse(await response.json());
}

export const listRoleChanges = (page: number): Promise<RoleChangeList> =>
  get(`/api/admin/role-changes${toSearch({ page })}`, RoleChangeListSchema);

export function listLogs(filters: LogFilters, now = new Date()): Promise<LogList> {
  const { from, to } = logDateRange(filters, now);
  const { level, source, requestId, page } = filters;
  return get(
    `/api/admin/logs${toSearch({ from, to, level, source, requestId, page })}`,
    LogListSchema,
  );
}

export const getLog = (id: string): Promise<LogDetail> =>
  get(`/api/admin/logs/${encodeURIComponent(id)}`, LogDetailSchema);
