"use client";

import { useTranslations } from "next-intl";
import { loadSession } from "@/lib/session";
import { Alert } from "./alert";

/** Mientras se carga la sesión, o si la API no responde. */
export function SessionFallback({ status }: { status: "loading" | "error" }) {
  const t = useTranslations("Account");
  if (status === "loading") {
    return (
      <p role="status" className="text-soft py-16 text-center">
        {t("loading")}
      </p>
    );
  }
  return (
    <div className="flex flex-col gap-4 py-8">
      <Alert>{t("unavailable")}</Alert>
      <button type="button" className="btn-outline" onClick={() => void loadSession()}>
        {t("retry")}
      </button>
    </div>
  );
}
