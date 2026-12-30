import {
  type AdminSheetRequestList,
  AdminSheetRequestListSchema,
  type Locale,
  type NoticeList,
  NoticeListSchema,
  type SheetRequestState,
  SheetRequestStateSchema,
} from "@music/schemas";
import { apiFetch } from "./session";

/** Peticiones de fichas y avisos (F-03, parte 1). Todas llevan la sesión. */

const work = (code: string, tail: string) => `/api/works/${encodeURIComponent(code)}/${tail}`;

export async function getSheetRequest(code: string): Promise<SheetRequestState> {
  return SheetRequestStateSchema.parse(await (await apiFetch(work(code, "sheet-request"))).json());
}

export async function requestSheet(code: string): Promise<SheetRequestState> {
  const response = await apiFetch(work(code, "sheet"), { method: "POST" });
  return SheetRequestStateSchema.parse(await response.json());
}

export async function listNotices(locale: Locale): Promise<NoticeList> {
  const response = await apiFetch(`/api/users/me/notices?locale=${locale}`);
  return NoticeListSchema.parse(await response.json());
}

export async function markNoticeRead(id: string): Promise<void> {
  await apiFetch(`/api/users/me/notices/${encodeURIComponent(id)}/read`, { method: "POST" });
}

export async function listSheetRequests(
  page: number,
  locale: Locale,
): Promise<AdminSheetRequestList> {
  const query = new URLSearchParams({ locale });
  if (page > 1) query.set("page", String(page));
  const response = await apiFetch(`/api/admin/sheet-requests?${query}`);
  return AdminSheetRequestListSchema.parse(await response.json());
}

export async function discardSheetRequest(id: string): Promise<void> {
  await apiFetch(`/api/admin/sheet-requests/${encodeURIComponent(id)}`, { method: "DELETE" });
}

export async function retrySheetRequest(id: string): Promise<void> {
  await apiFetch(`/api/admin/sheet-requests/${encodeURIComponent(id)}/retry`, { method: "POST" });
}
