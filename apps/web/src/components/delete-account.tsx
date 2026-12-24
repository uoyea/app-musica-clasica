"use client";

import { MAX_EMAIL_LENGTH, type Me } from "@music/schemas";
import { useTranslations } from "next-intl";
import { type FormEvent, useEffect, useRef, useState } from "react";
import { useRouter } from "@/i18n/navigation";
import { deleteAccount, downloadData } from "@/lib/account";
import { useAction } from "@/lib/use-action";
import { Alert } from "./alert";
import { Icon } from "./icon";

const LOST = ["profile", "preferences", "sessions"] as const;

export function DeleteAccount({ me, onCancel }: { me: Me; onCancel: () => void }) {
  const t = useTranslations("DeleteAccount");
  const errors = useTranslations("Errors");
  const profile = useTranslations("Profile");
  const router = useRouter();
  const title = useRef<HTMLHeadingElement>(null);
  const [email, setEmail] = useState("");
  const { pending, error, run } = useAction();

  // Sustituye al perfil en la misma página: el foco pasa aquí para que se anuncie.
  useEffect(() => {
    title.current?.focus();
    window.scrollTo(0, 0);
  }, []);

  function submit(event: FormEvent) {
    event.preventDefault();
    void run(async () => {
      await deleteAccount({ email });
      router.replace("/");
    });
  }

  return (
    <form onSubmit={submit} className="flex flex-col gap-5">
      <h1 ref={title} tabIndex={-1} className="font-display text-4xl leading-tight outline-none">
        {t("title")}
      </h1>
      <p>{t("intro")}</p>
      <ul className="text-soft list-disc space-y-1 pl-5 text-sm">
        {LOST.map((key) => (
          <li key={key}>{t(`lost.${key}`)}</li>
        ))}
      </ul>
      <button
        type="button"
        disabled={pending}
        onClick={() => void run(() => downloadData(profile("fileName")))}
        className="border-line bg-surface hover:bg-tint focus-ring flex cursor-pointer items-center gap-3 rounded-xl border p-3.5 text-left"
      >
        <Icon name="download" className="text-accent size-5" />
        <span>
          <span className="block font-semibold">{t("download")}</span>
          <span className="text-soft block text-sm">{t("downloadHelp")}</span>
        </span>
      </button>
      <label className="flex flex-col gap-2 text-sm font-semibold">
        <span>{t("confirm", { email: me.email })}</span>
        <input
          type="email"
          required
          autoComplete="off"
          maxLength={MAX_EMAIL_LENGTH}
          value={email}
          onChange={(event) => setEmail(event.target.value)}
          className="border-control bg-raised focus-ring h-12 rounded-lg border px-3.5 text-base font-normal"
        />
      </label>
      {error && <Alert>{errors(error)}</Alert>}
      <button type="submit" disabled={pending || email.trim() === ""} className="btn-primary">
        {t("submit")}
      </button>
      <button type="button" onClick={onCancel} className="btn hover:bg-tint">
        {t("cancel")}
      </button>
    </form>
  );
}
