"use client";

import { type Locale, type Notice, workPath } from "@music/schemas";
import { useLocale, useTranslations } from "next-intl";
import NextLink from "next/link";
import { useState } from "react";
import { listNotices, markNoticeRead } from "@/lib/sheets";
import { useApi } from "@/lib/use-api";
import { useSession } from "@/lib/use-session";
import { Icon } from "./icon";

/**
 * Avisos bajo la cabecera (F-03): solo para quien tiene cuenta y avisos sin leer. Al cerrarlo o al
 * abrir su enlace, queda leído.
 */
export function NoticeBar() {
  const session = useSession();
  if (session.status !== "user" || session.me.onboardingPending) return null;
  return <Notices />;
}

function Notices() {
  const t = useTranslations("Notices");
  const locale = useLocale() as Locale;
  const { state } = useApi(() => listNotices(locale), locale);
  const [closed, setClosed] = useState<ReadonlySet<string>>(new Set());
  if (state.status !== "ready") return null;
  const open = state.data.items.filter((notice) => !closed.has(notice.id));
  if (open.length === 0) return null;

  const close = (id: string) => {
    setClosed((previous) => new Set(previous).add(id));
    // Si falla, volverá a salir la próxima vez: no hace falta molestar a la persona.
    void markNoticeRead(id).catch(() => undefined);
  };
  return (
    <section aria-label={t("label")} className="border-line bg-tint border-b">
      <ul className="mx-auto flex max-w-6xl flex-col px-4 sm:px-8">
        {open.map((notice) => (
          <NoticeLine
            key={notice.id}
            notice={notice}
            locale={locale}
            onClose={() => close(notice.id)}
          />
        ))}
      </ul>
    </section>
  );
}

function NoticeLine({
  notice,
  locale,
  onClose,
}: {
  notice: Notice;
  locale: Locale;
  onClose: () => void;
}) {
  const t = useTranslations("Notices");
  const href = workPath(locale, notice.work.slug, notice.work.code);
  return (
    <li className="border-line flex items-center gap-3 border-t py-2 first:border-t-0">
      <p className="flex-1 text-sm">
        {t.rich(notice.type, {
          title: notice.work.title,
          link: (chunks) => (
            <NextLink href={href} className="link font-semibold" onClick={onClose}>
              {chunks}
            </NextLink>
          ),
        })}
      </p>
      <button
        type="button"
        aria-label={t("close", { title: notice.work.title })}
        className="focus-ring text-soft flex size-11 shrink-0 items-center justify-center rounded-full"
        onClick={onClose}
      >
        <Icon name="close" className="size-5" />
      </button>
    </li>
  );
}
