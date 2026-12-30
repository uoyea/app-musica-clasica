"use client";

import { useTranslations } from "next-intl";
import type { ReactNode } from "react";
import { Link, usePathname } from "@/i18n/navigation";
import { useSession } from "@/lib/use-session";
import { Icon, type IconName } from "../icon";
import { NotFoundMessage } from "../not-found-message";
import { SessionFallback } from "../session-fallback";

const SECTIONS = [
  { href: "/admin", key: "overview", icon: "grid" },
  { href: "/admin/users", key: "users", icon: "users" },
  { href: "/admin/logs", key: "logs", icon: "list" },
  { href: "/admin/requests", key: "requests", icon: "document" },
] as const satisfies readonly { href: string; key: string; icon: IconName }[];

/**
 * Solo entra el SuperAdmin. A los demás, «no encontrado» y ningún dato: no se pide nada a la API.
 * Aun así, quien manda es la API, que responde FORBIDDEN (F-18).
 */
export function AdminShell({ children }: { children: ReactNode }) {
  const session = useSession();
  if (session.status === "loading" || session.status === "error") {
    return (
      <main className="mx-auto w-full max-w-lg flex-1 px-5">
        <SessionFallback status={session.status} />
      </main>
    );
  }
  if (session.status !== "user" || session.me.role !== "SUPERADMIN") return <NotFoundMessage />;

  return (
    <div className="mx-auto w-full max-w-6xl flex-1 px-4 pb-10 sm:px-8 md:grid md:grid-cols-[13rem_minmax(0,1fr)] md:gap-8 md:pt-8">
      <AdminNav />
      <main className="min-w-0">{children}</main>
    </div>
  );
}

/** En el móvil, pestañas fijas bajo la cabecera; en escritorio, una barra lateral. */
function AdminNav() {
  const t = useTranslations("Admin.nav");
  const pathname = usePathname();
  const back = (
    <Link
      href="/"
      className="focus-ring text-soft flex min-h-11 items-center gap-2 rounded-md text-sm"
    >
      <Icon name="back" className="size-4" />
      {t("back")}
    </Link>
  );

  return (
    <div className="md:bg-ink md:text-paper md:sticky md:top-6 md:flex md:h-fit md:flex-col md:gap-4 md:rounded-2xl md:p-3">
      <div className="pt-2 md:hidden">{back}</div>
      <nav
        aria-label={t("label")}
        className="border-line bg-page sticky top-0 z-10 -mx-4 border-b px-4 sm:-mx-8 sm:px-8 md:static md:m-0 md:border-0 md:bg-transparent md:p-0"
      >
        <ul className="flex md:flex-col md:gap-1">
          {SECTIONS.map(({ href, key, icon }) => {
            const current = pathname === href;
            return (
              <li key={key} className="flex-1">
                <Link
                  href={href}
                  aria-current={current ? "page" : undefined}
                  className={`focus-ring flex min-h-12 items-center justify-center gap-2 border-b-2 text-sm font-semibold md:justify-start md:rounded-xl md:border-0 md:px-3 ${
                    current
                      ? "border-accent text-accent md:text-gold md:bg-white/10"
                      : "text-soft md:text-paper border-transparent md:hover:bg-white/5"
                  }`}
                >
                  <Icon name={icon} className="hidden size-5 md:block" />
                  {t(key)}
                </Link>
              </li>
            );
          })}
        </ul>
      </nav>
      <div className="hidden md:block md:px-3 [&_a]:text-paper/70">{back}</div>
    </div>
  );
}

/** Título de cada apartado, con lo que tenga al lado (los filtros). */
export function AdminHeader({
  title,
  intro,
  children,
}: {
  title: string;
  intro: string;
  children?: ReactNode;
}) {
  const t = useTranslations("Admin");
  return (
    <header className="border-line flex flex-col gap-4 border-b pt-6 pb-5 md:pt-0">
      <div>
        <p className="eyebrow">{t("eyebrow")}</p>
        <h1 className="font-display mt-1 text-4xl leading-tight">{title}</h1>
        <p className="text-soft mt-1 text-sm">{intro}</p>
      </div>
      {children}
    </header>
  );
}
