"use client";

import type { AdminStats } from "@music/schemas";
import { useFormatter, useTranslations } from "next-intl";
import type { ComponentProps, ReactNode } from "react";
import { Link } from "@/i18n/navigation";
import { getStats } from "@/lib/admin";
import { useApi } from "@/lib/use-api";
import { AdminHeader } from "./admin-shell";
import { Loading } from "./admin-common";

/** Las cifras se calculan al abrir la página (F-18). */
export function AdminOverview() {
  const t = useTranslations("Admin");
  const { state, reload } = useApi(getStats, "stats");
  return (
    <>
      <AdminHeader title={t("nav.overview")} intro={t("overview.intro")} />
      <div className="pt-6">
        <Loading state={state} onRetry={reload}>
          {(stats) => <Figures stats={stats} />}
        </Loading>
      </div>
    </>
  );
}

function Figures({ stats }: { stats: AdminStats }) {
  const t = useTranslations("Admin.overview");
  const format = useFormatter();
  const n = (value: number) => format.number(value);
  return (
    <ul className="grid grid-cols-2 gap-3 lg:grid-cols-4">
      <Figure label={t("users")} value={n(stats.users.total)}>
        {t("pending", { count: stats.users.pendingOnboarding })} ·{" "}
        <SmallLink href="/admin/users">{t("seeUsers")}</SmallLink>
      </Figure>
      <Figure label={t("newThisWeek")} value={n(stats.newThisWeek)}>
        {t("last7Days")}
      </Figure>
      <Figure label={t("active")} value={n(stats.activeLast30Days)}>
        {t("last30Days")}
      </Figure>
      <Figure label={t("admins")} value={n(stats.admins)} />
      <Figure label={t("recentErrors")} value={n(stats.recentErrors)}>
        {t("last24Hours")} ·{" "}
        <SmallLink href={{ pathname: "/admin/logs", query: { level: "ERROR" } }}>
          {t("seeLogs")}
        </SmallLink>
      </Figure>
      <Figure label={t("works")} value={stats.works ? n(stats.works.generated) : "—"}>
        {stats.works ? null : t("noWorks")}
      </Figure>
      <Figure label={t("unreviewed")} value={stats.works ? n(stats.works.unreviewed) : "—"}>
        {stats.works ? null : t("noWorks")}
      </Figure>
    </ul>
  );
}

function Figure({
  label,
  value,
  children,
}: {
  label: string;
  value: string;
  children?: ReactNode;
}) {
  return (
    <li className="border-line bg-surface flex flex-col rounded-2xl border p-4">
      <span className="text-soft text-sm">{label}</span>
      <span className="font-display mt-1 text-4xl font-semibold">{value}</span>
      {children && <span className="text-soft mt-1 text-xs">{children}</span>}
    </li>
  );
}

function SmallLink(props: ComponentProps<typeof Link>) {
  return <Link {...props} className="link font-semibold" />;
}
