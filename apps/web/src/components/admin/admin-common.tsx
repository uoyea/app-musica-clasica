"use client";

import { PAGE_SIZE, type EffectiveRole, type LogLevel } from "@music/schemas";
import { useFormatter, useTranslations } from "next-intl";
import type { ApiState } from "@/lib/use-api";
import { Alert } from "../alert";

/** Mientras carga, o si la API falla, con el texto de su código. */
export function Loading<T>({
  state,
  onRetry,
  children,
}: {
  state: ApiState<T>;
  onRetry: () => void;
  children: (data: T) => React.ReactNode;
}) {
  const t = useTranslations("Admin");
  const errors = useTranslations("Errors");
  if (state.status === "ready") return children(state.data);
  if (state.status === "loading") {
    return (
      <p role="status" className="text-soft py-10 text-center">
        {t("loading")}
      </p>
    );
  }
  return (
    <div className="flex flex-col items-start gap-3 py-6">
      <Alert>{errors(state.code)}</Alert>
      <button type="button" className="btn-outline" onClick={onRetry}>
        {t("retry")}
      </button>
    </div>
  );
}

export function Pagination({
  page,
  total,
  onPage,
}: {
  page: number;
  total: number;
  onPage: (page: number) => void;
}) {
  const t = useTranslations("Admin.pagination");
  const pages = Math.max(1, Math.ceil(total / PAGE_SIZE));
  if (pages === 1) return null;
  return (
    <nav aria-label={t("label")} className="flex items-center justify-between gap-3 pt-4">
      <button
        type="button"
        className="btn-outline min-h-11 px-4 text-sm"
        disabled={page <= 1}
        onClick={() => onPage(page - 1)}
      >
        {t("previous")}
      </button>
      <span className="text-soft text-sm">{t("page", { page, pages })}</span>
      <button
        type="button"
        className="btn-outline min-h-11 px-4 text-sm"
        disabled={page >= pages}
        onClick={() => onPage(page + 1)}
      >
        {t("next")}
      </button>
    </nav>
  );
}

const BADGE = "inline-block rounded-full px-2 py-0.5 text-xs font-semibold whitespace-nowrap";

export function RoleBadge({ role }: { role: EffectiveRole }) {
  const t = useTranslations("Profile.roles");
  const style =
    role === "SUPERADMIN"
      ? "bg-text text-page"
      : role === "ADMIN"
        ? "bg-tint text-accent"
        : "bg-line text-soft";
  return <span className={`${BADGE} ${style}`}>{t(role)}</span>;
}

export function PendingBadge() {
  const t = useTranslations("Admin.users");
  return <span className={`${BADGE} bg-gold/25 text-text`}>{t("pending")}</span>;
}

export function LevelBadge({ level }: { level: LogLevel }) {
  const t = useTranslations("Admin.logs.levels");
  const style =
    level === "ERROR"
      ? "bg-tint text-accent"
      : level === "WARN"
        ? "bg-gold/25 text-text"
        : "bg-line text-soft";
  return <span className={`${BADGE} ${style}`}>{t(level)}</span>;
}

/** «hoy», «ayer» o la fecha, en el idioma de la página. */
export function useDayLabel() {
  const t = useTranslations("Admin.users");
  const format = useFormatter();
  return (iso: string | null) => {
    if (iso === null) return t("never");
    const date = new Date(iso);
    const start = new Date();
    start.setHours(0, 0, 0, 0);
    if (date >= start) return t("today");
    if (date >= new Date(start.getTime() - 24 * 60 * 60 * 1000)) return t("yesterday");
    return format.dateTime(date, { dateStyle: "medium" });
  };
}
