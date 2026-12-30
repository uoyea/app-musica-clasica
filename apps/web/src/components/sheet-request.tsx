"use client";

import type { SheetRequestState, SheetStatus } from "@music/schemas";
import { useTranslations } from "next-intl";
import { useState } from "react";
import { usePathname } from "@/i18n/navigation";
import { getSheetRequest, requestSheet } from "@/lib/sheets";
import { useAction } from "@/lib/use-action";
import { useApi } from "@/lib/use-api";
import { useSession } from "@/lib/use-session";
import { Alert } from "./alert";
import { GoogleButton } from "./google-button";

/**
 * Obra sin ficha (F-03): un visitante ve la invitación a crear su cuenta; quien tiene cuenta, el
 * botón para pedirla. Pedirla no llama a la IA: solo la deja en la cola. No se promete fecha.
 */
export function SheetRequest({ code, status }: { code: string; status: SheetStatus }) {
  const session = useSession();
  if (status === "READY") return null;
  if (session.status === "visitor") return <VisitorCard status={status} />;
  if (session.status !== "user") return null;
  return <ListenerCard code={code} />;
}

function Card({
  eyebrow,
  title,
  children,
}: {
  eyebrow: string;
  title: string;
  children: React.ReactNode;
}) {
  return (
    <section className="bg-ink text-paper border-line flex flex-col gap-3 rounded-2xl border p-5">
      <p className="eyebrow text-gold">{eyebrow}</p>
      <h2 className="font-display text-2xl leading-tight">{title}</h2>
      {children}
    </section>
  );
}

function VisitorCard({ status }: { status: SheetStatus }) {
  const t = useTranslations("Sheet");
  const pathname = usePathname();
  return (
    <Card
      eyebrow={t(status === "PENDING" ? "pendingEyebrow" : "newEyebrow")}
      title={t(status === "PENDING" ? "pendingTitle" : "noneTitle")}
    >
      <p className="text-paper/80 text-sm leading-relaxed">
        {t(status === "PENDING" ? "pendingVisitor" : "noneVisitor")}
      </p>
      <GoogleButton returnTo={pathname} />
    </Card>
  );
}

function ListenerCard({ code }: { code: string }) {
  const t = useTranslations("Sheet");
  const errors = useTranslations("Errors");
  const loaded = useApi(() => getSheetRequest(code), code);
  const [after, setAfter] = useState<SheetRequestState | null>(null);
  const { pending, error, run } = useAction();

  if (loaded.state.status === "loading") return null;
  if (loaded.state.status === "error") return <Alert>{errors(loaded.state.code)}</Alert>;
  const state = after ?? loaded.state.data;
  if (state.sheetStatus === "READY") return null;

  if (state.requested) {
    return (
      <Card eyebrow={t("pendingEyebrow")} title={t("pendingTitle")}>
        <p role="status" className="text-paper/80 text-sm leading-relaxed">
          {t("requested")}
        </p>
      </Card>
    );
  }

  const full = state.limit !== null && state.pending >= state.limit;
  const isPending = state.sheetStatus === "PENDING";
  return (
    <Card
      eyebrow={t(isPending ? "pendingEyebrow" : "newEyebrow")}
      title={t(isPending ? "pendingTitle" : "noneTitle")}
    >
      <p className="text-paper/80 text-sm leading-relaxed">
        {t(isPending ? "pendingListener" : "noneListener")}
      </p>
      {error && <Alert>{errors(error)}</Alert>}
      {full ? (
        <p className="text-paper/80 text-sm">{t("full", { limit: state.limit ?? 0 })}</p>
      ) : (
        <button
          type="button"
          className="bg-gold text-ink focus-ring min-h-12 rounded-full px-5 font-semibold disabled:opacity-60"
          disabled={pending}
          onClick={() => void run(async () => setAfter(await requestSheet(code)))}
        >
          {t(isPending ? "askToo" : "ask")}
        </button>
      )}
    </Card>
  );
}
