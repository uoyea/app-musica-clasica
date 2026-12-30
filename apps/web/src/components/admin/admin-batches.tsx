"use client";

import { type AdminSheetRequest, type Locale, workPath } from "@music/schemas";
import { useLocale, useTranslations } from "next-intl";
import NextLink from "next/link";
import { useSearchParams } from "next/navigation";
import { useEffect, useId, useRef, useState } from "react";
import { useRouter } from "@/i18n/navigation";
import { pageOf } from "@/lib/admin-filters";
import { discardSheetRequest, listSheetRequests, retrySheetRequest } from "@/lib/sheets";
import { useAction } from "@/lib/use-action";
import { useApi } from "@/lib/use-api";
import { Alert } from "../alert";
import { AdminHeader } from "./admin-shell";
import { Loading, Pagination, useDayLabel } from "./admin-common";
import { GeneratorToken } from "./generator-token";

/** Lotes (F-22): el token del generador local y las fichas que piden los usuarios. */
export function AdminBatches() {
  const t = useTranslations("Admin");
  return (
    <>
      <AdminHeader title={t("nav.batches")} intro={t("batches.intro")} />
      <GeneratorToken />
      <Requests />
    </>
  );
}

/**
 * Las fichas que piden los usuarios: cuántas personas quieren cada una y desde cuándo, nunca
 * quiénes. Una fallida se puede reintentar; una que no se está generando, descartar.
 */
function Requests() {
  const t = useTranslations("Admin");
  const errors = useTranslations("Errors");
  const router = useRouter();
  const locale = useLocale() as Locale;
  const page = pageOf(useSearchParams(), "page");
  const requests = useApi(() => listSheetRequests(page, locale), `${locale}|${page}`);
  const [discarding, setDiscarding] = useState<AdminSheetRequest | null>(null);
  const [done, setDone] = useState<string | null>(null);
  const retry = useAction();

  return (
    <section aria-labelledby="requests-title" className="pt-6">
      <h2 id="requests-title" className="font-display text-2xl">
        {t("requests.title")}
      </h2>
      <p className="text-soft mt-1 text-sm">{t("requests.intro")}</p>
      {done && (
        <p role="status" className="bg-tint mt-4 rounded-xl px-3.5 py-3 text-sm">
          {done}
        </p>
      )}
      {retry.error && <Alert>{errors(retry.error)}</Alert>}
      <div className="pt-4">
        <Loading state={requests.state} onRetry={requests.reload}>
          {(list) => (
            <>
              <p className="text-soft mb-2 text-sm">{t("requests.count", { count: list.total })}</p>
              {list.items.length === 0 ? (
                <p className="text-soft py-8 text-center">{t("requests.empty")}</p>
              ) : (
                <ul>
                  {list.items.map((item) => (
                    <RequestLine
                      key={item.id}
                      item={item}
                      locale={locale}
                      onDiscard={() => setDiscarding(item)}
                      onRetry={() =>
                        void retry.run(async () => {
                          await retrySheetRequest(item.id);
                          setDone(t("requests.retried", { title: item.work.title }));
                          requests.reload();
                        })
                      }
                      retrying={retry.pending}
                    />
                  ))}
                </ul>
              )}
              <Pagination
                page={list.page}
                total={list.total}
                onPage={(next) =>
                  router.replace(
                    { pathname: "/admin/batches", query: next > 1 ? { page: String(next) } : {} },
                    { scroll: false },
                  )
                }
              />
            </>
          )}
        </Loading>
      </div>
      <ConfirmDiscard
        item={discarding}
        onClose={() => setDiscarding(null)}
        onDone={(item) => {
          setDiscarding(null);
          setDone(t("requests.discarded", { title: item.work.title }));
          requests.reload();
        }}
      />
    </section>
  );
}

function RequestLine({
  item,
  locale,
  onDiscard,
  onRetry,
  retrying,
}: {
  item: AdminSheetRequest;
  locale: Locale;
  onDiscard: () => void;
  onRetry: () => void;
  retrying: boolean;
}) {
  const t = useTranslations("Admin.requests");
  const day = useDayLabel();
  return (
    <li className="border-line flex flex-wrap items-center gap-x-4 gap-y-2 border-b py-3">
      <div className="min-w-0 flex-1">
        <NextLink
          href={workPath(locale, item.work.slug, item.work.code)}
          className="link font-semibold"
        >
          {item.work.title}
        </NextLink>
        <p className="text-soft text-sm">{item.work.composer}</p>
        <p className="text-soft mt-1 text-xs">
          {t("people", { count: item.people })} · {t("since", { day: day(item.requestedAt) })} ·{" "}
          {t(`status.${item.status}`)}
        </p>
      </div>
      {item.status === "FAILED" && (
        <button
          type="button"
          className="btn-outline min-h-11 px-4 text-sm"
          disabled={retrying}
          onClick={onRetry}
        >
          {t("retry")}
        </button>
      )}
      {item.status !== "RESERVED" && (
        <button type="button" className="btn-outline min-h-11 px-4 text-sm" onClick={onDiscard}>
          {t("discard")}
        </button>
      )}
    </li>
  );
}

function ConfirmDiscard({
  item,
  onClose,
  onDone,
}: {
  item: AdminSheetRequest | null;
  onClose: () => void;
  onDone: (item: AdminSheetRequest) => void;
}) {
  const t = useTranslations("Admin.requests");
  const errors = useTranslations("Errors");
  const dialog = useRef<HTMLDialogElement>(null);
  const titleId = useId();
  const { pending, error, run } = useAction();

  useEffect(() => {
    if (item !== null && !dialog.current?.open) dialog.current?.showModal();
    if (item === null) dialog.current?.close();
  }, [item]);

  return (
    <dialog
      ref={dialog}
      aria-labelledby={titleId}
      onClose={onClose}
      className="bg-page text-text m-auto mb-0 w-full max-w-none rounded-t-3xl shadow-2xl backdrop:bg-black/55 sm:mb-auto sm:max-w-md sm:rounded-3xl"
    >
      {item && (
        <div className="flex flex-col gap-4 px-5 pt-5 pb-8 sm:p-6">
          <h2 id={titleId} className="font-display text-3xl">
            {t("confirmTitle")}
          </h2>
          <p className="font-semibold">{item.work.title}</p>
          <p className="text-soft text-sm">{t("confirmText", { count: item.people })}</p>
          {error && <Alert>{errors(error)}</Alert>}
          <div className="flex flex-col-reverse gap-2 sm:flex-row sm:justify-end">
            <button type="button" className="btn-outline" onClick={() => dialog.current?.close()}>
              {t("cancel")}
            </button>
            <button
              type="button"
              className="btn-primary"
              disabled={pending}
              onClick={() =>
                void run(async () => {
                  await discardSheetRequest(item.id);
                  onDone(item);
                })
              }
            >
              {t("discard")}
            </button>
          </div>
        </div>
      )}
    </dialog>
  );
}
