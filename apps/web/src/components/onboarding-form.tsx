"use client";

import { type Me, switchPathLocale } from "@music/schemas";
import { useTranslations } from "next-intl";
import { useRouter } from "next/navigation";
import { type FormEvent, useEffect, useState } from "react";
import { Link } from "@/i18n/navigation";
import { completeOnboarding } from "@/lib/account";
import { rememberLocale } from "@/lib/locale-cookie";
import { useAction } from "@/lib/use-action";
import { useLevelOptions, useLocaleOptions } from "@/lib/use-options";
import { useSession } from "@/lib/use-session";
import { AccountInvitation } from "./account-invitation";
import { Alert } from "./alert";
import { OptionCards } from "./option-field";
import { SessionFallback } from "./session-fallback";

export function OnboardingForm({ returnTo }: { returnTo: string }) {
  const session = useSession();
  if (session.status === "visitor") return <AccountInvitation returnTo={returnTo} />;
  if (session.status !== "user") return <SessionFallback status={session.status} />;
  if (!session.me.onboardingPending) return <Leave to={returnTo} me={session.me} />;
  return <Form me={session.me} />;
}

/** Con los textos aceptados, vuelve a la página en la que estaba, en el idioma elegido. */
function Leave({ to, me }: { to: string; me: Me }) {
  const router = useRouter();
  const path = switchPathLocale(to, me.locale);
  useEffect(() => router.replace(path), [router, path]);
  return <SessionFallback status="loading" />;
}

function Form({ me }: { me: Me }) {
  const t = useTranslations("Onboarding");
  const errors = useTranslations("Errors");
  const [locale, setLocale] = useState(me.locale);
  const [level, setLevel] = useState(me.level);
  const [accepted, setAccepted] = useState(false);
  const { pending, error, run } = useAction();
  const localeOptions = useLocaleOptions();
  const levelOptions = useLevelOptions();

  function submit(event: FormEvent) {
    event.preventDefault();
    void run(async () => {
      await completeOnboarding({ legalAccepted: true, locale, level });
      rememberLocale(locale);
    });
  }

  // Se abren aparte para no perder lo ya elegido.
  const legalLink = (href: "/privacy" | "/terms") =>
    function LegalLink(chunks: React.ReactNode) {
      return (
        <Link href={href} target="_blank" className="link">
          {chunks}
        </Link>
      );
    };

  return (
    <form onSubmit={submit} className="flex flex-col gap-6">
      <div>
        <p className="eyebrow">{t("eyebrow")}</p>
        <h1 className="font-display mt-2 text-4xl leading-tight">
          {t("title", { name: me.displayName })}
        </h1>
        <p className="text-soft mt-2 text-sm">{t("intro")}</p>
      </div>
      <fieldset>
        <legend className="mb-2.5 font-semibold">{t("locale")}</legend>
        <div className="grid grid-cols-2 gap-2.5">
          <OptionCards name="locale" options={localeOptions} value={locale} onChange={setLocale} />
        </div>
      </fieldset>
      <fieldset aria-describedby="level-help">
        <legend className="font-semibold">{t("level")}</legend>
        <p id="level-help" className="text-soft mt-1 mb-2.5 text-sm">
          {t("levelHelp")}
        </p>
        <div className="flex flex-col gap-2.5">
          <OptionCards name="level" options={levelOptions} value={level} onChange={setLevel} />
        </div>
      </fieldset>
      <label className="flex items-start gap-3 text-sm leading-relaxed">
        <input
          type="checkbox"
          required
          checked={accepted}
          onChange={(event) => setAccepted(event.target.checked)}
          className="accent-accent mt-0.5 size-5 shrink-0"
        />
        <span>
          {t.rich("legal", { privacy: legalLink("/privacy"), terms: legalLink("/terms") })}
        </span>
      </label>
      {error && <Alert>{errors(error)}</Alert>}
      <div className="flex flex-col gap-2">
        <button type="submit" disabled={!accepted || pending} className="btn-primary">
          {t("submit")}
        </button>
        {!accepted && <p className="text-soft text-center text-xs">{t("submitHelp")}</p>}
      </div>
      <p className="text-center text-sm">
        <Link href="/profile" className="link">
          {t("manage")}
        </Link>
      </p>
    </form>
  );
}
