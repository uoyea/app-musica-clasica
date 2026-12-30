"use client";

import type { CreatedGeneratorToken } from "@music/schemas";
import { useFormatter, useTranslations } from "next-intl";
import { type ReactNode, useEffect, useId, useRef, useState } from "react";
import {
  createGeneratorToken,
  getGeneratorToken,
  revokeGeneratorToken,
} from "@/lib/generator-token";
import { useAction } from "@/lib/use-action";
import { useApi } from "@/lib/use-api";
import { Alert } from "../alert";
import { Loading, useDayLabel } from "./admin-common";

type Pending = "create" | "revoke" | null;

/**
 * El token del generador local (F-22). Se ve una sola vez, al crearlo: después solo se sabe si hay
 * uno, cuándo caduca y cuándo se usó. Crear otro anula el anterior.
 */
export function GeneratorToken() {
  const t = useTranslations("Admin.generator");
  const format = useFormatter();
  const day = useDayLabel();
  const status = useApi(getGeneratorToken, "generator-token");
  const [confirm, setConfirm] = useState<Pending>(null);
  const [created, setCreated] = useState<CreatedGeneratorToken | null>(null);
  const [revoked, setRevoked] = useState(false);

  return (
    <section aria-labelledby="generator-title" className="border-line border-b pt-6 pb-6">
      <h2 id="generator-title" className="font-display text-2xl">
        {t("title")}
      </h2>
      <p className="text-soft mt-1 text-sm">{t("intro")}</p>
      {created && <NewToken token={created} />}
      {revoked && (
        <p role="status" className="bg-tint mt-4 rounded-xl px-3.5 py-3 text-sm">
          {t("revoked")}
        </p>
      )}
      <div className="mt-4">
        <Loading state={status.state} onRetry={status.reload}>
          {({ active }) => (
            <div className="flex flex-wrap items-center gap-x-4 gap-y-3">
              <p className="min-w-0 flex-1 text-sm">
                {active === null
                  ? t("none")
                  : t("active", {
                      expires: format.dateTime(new Date(active.expiresAt), { dateStyle: "medium" }),
                      used: day(active.lastUsedAt),
                    })}
              </p>
              {active !== null && (
                <button
                  type="button"
                  className="btn-outline min-h-11 px-4 text-sm"
                  onClick={() => setConfirm("revoke")}
                >
                  {t("revoke")}
                </button>
              )}
              <button
                type="button"
                className="btn-primary min-h-11 px-4 text-sm"
                onClick={() => setConfirm("create")}
              >
                {active === null ? t("create") : t("replace")}
              </button>
            </div>
          )}
        </Loading>
      </div>
      <ConfirmToken
        pending={confirm}
        replacing={status.state.status === "ready" && status.state.data.active !== null}
        onClose={() => setConfirm(null)}
        onCreated={(token) => {
          setConfirm(null);
          setRevoked(false);
          setCreated(token);
          status.reload();
        }}
        onRevoked={() => {
          setConfirm(null);
          setCreated(null);
          setRevoked(true);
          status.reload();
        }}
      />
    </section>
  );
}

/** El token recién creado: se puede copiar ahora, y no se vuelve a ver. */
function NewToken({ token }: { token: CreatedGeneratorToken }) {
  const t = useTranslations("Admin.generator");
  const inputId = useId();
  const [copied, setCopied] = useState(false);
  return (
    <div role="status" className="bg-tint mt-4 flex flex-col gap-2 rounded-xl px-3.5 py-3">
      <label htmlFor={inputId} className="text-sm font-semibold">
        {t("createdLabel")}
      </label>
      <div className="flex flex-wrap gap-2">
        <input
          id={inputId}
          readOnly
          value={token.token}
          onFocus={(event) => event.currentTarget.select()}
          className="border-line bg-page min-h-11 min-w-0 flex-1 rounded-lg border px-3 font-mono text-sm"
        />
        <button
          type="button"
          className="btn-outline min-h-11 px-4 text-sm"
          onClick={() =>
            void navigator.clipboard.writeText(token.token).then(
              () => setCopied(true),
              () => setCopied(false),
            )
          }
        >
          {copied ? t("copied") : t("copy")}
        </button>
      </div>
      <p className="text-soft text-sm">{t("createdHint")}</p>
    </div>
  );
}

function ConfirmToken({
  pending,
  replacing,
  onClose,
  onCreated,
  onRevoked,
}: {
  pending: Pending;
  replacing: boolean;
  onClose: () => void;
  onCreated: (token: CreatedGeneratorToken) => void;
  onRevoked: () => void;
}) {
  const t = useTranslations("Admin.generator");
  const errors = useTranslations("Errors");
  const dialog = useRef<HTMLDialogElement>(null);
  const titleId = useId();
  const { pending: busy, error, run } = useAction();

  useEffect(() => {
    if (pending !== null && !dialog.current?.open) dialog.current?.showModal();
    if (pending === null) dialog.current?.close();
  }, [pending]);

  let body: ReactNode = null;
  if (pending !== null) {
    const revoke = pending === "revoke";
    body = (
      <div className="flex flex-col gap-4 px-5 pt-5 pb-8 sm:p-6">
        <h2 id={titleId} className="font-display text-3xl">
          {revoke ? t("revokeTitle") : replacing ? t("replaceTitle") : t("createTitle")}
        </h2>
        <p className="text-soft text-sm">
          {revoke ? t("revokeText") : replacing ? t("replaceText") : t("createText")}
        </p>
        {error && <Alert>{errors(error)}</Alert>}
        <div className="flex flex-col-reverse gap-2 sm:flex-row sm:justify-end">
          <button type="button" className="btn-outline" onClick={() => dialog.current?.close()}>
            {t("cancel")}
          </button>
          <button
            type="button"
            className="btn-primary"
            disabled={busy}
            onClick={() =>
              void run(async () => {
                if (revoke) {
                  await revokeGeneratorToken();
                  onRevoked();
                } else {
                  onCreated(await createGeneratorToken());
                }
              })
            }
          >
            {revoke ? t("revoke") : replacing ? t("replace") : t("create")}
          </button>
        </div>
      </div>
    );
  }

  return (
    <dialog
      ref={dialog}
      aria-labelledby={titleId}
      onClose={onClose}
      className="bg-page text-text m-auto mb-0 w-full max-w-none rounded-t-3xl shadow-2xl backdrop:bg-black/55 sm:mb-auto sm:max-w-md sm:rounded-3xl"
    >
      {body}
    </dialog>
  );
}
