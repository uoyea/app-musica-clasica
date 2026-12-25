"use client";

import type { Me } from "@music/schemas";
import { useTranslations } from "next-intl";
import { useState, useSyncExternalStore } from "react";
import { Link, useRouter } from "@/i18n/navigation";
import { downloadData, updateMe } from "@/lib/account";
import { rememberLocale } from "@/lib/locale-cookie";
import { signOut } from "@/lib/session";
import { getTheme, setTheme, subscribeTheme } from "@/lib/theme";
import { useAction } from "@/lib/use-action";
import { useLevelOptions, useLocaleOptions, useThemeOptions } from "@/lib/use-options";
import { useSession } from "@/lib/use-session";
import { AccountInvitation } from "./account-invitation";
import { Alert } from "./alert";
import { Avatar } from "./avatar";
import { DeleteAccount } from "./delete-account";
import { Icon } from "./icon";
import { PreferenceRow, ROW_CLASS } from "./preference-row";
import { SessionFallback } from "./session-fallback";

export function ProfilePanel() {
  const session = useSession();
  const [deleting, setDeleting] = useState(false);
  if (session.status === "visitor") {
    return (
      <div className="flex justify-center">
        <AccountInvitation headingLevel="h1" />
      </div>
    );
  }
  if (session.status !== "user") return <SessionFallback status={session.status} />;
  if (deleting) return <DeleteAccount me={session.me} onCancel={() => setDeleting(false)} />;
  return <Profile me={session.me} onDelete={() => setDeleting(true)} />;
}

function Profile({ me, onDelete }: { me: Me; onDelete: () => void }) {
  const t = useTranslations("Profile");
  const errors = useTranslations("Errors");
  const router = useRouter();
  const theme = useSyncExternalStore(subscribeTheme, getTheme, () => "system" as const);
  const localeOptions = useLocaleOptions();
  const levelOptions = useLevelOptions();
  const themeOptions = useThemeOptions();
  const { pending, error, run } = useAction();

  return (
    <div className="flex flex-col gap-7">
      <section className="flex items-center gap-4">
        <Avatar name={me.displayName} url={me.avatarUrl} className="size-16 text-2xl shadow-md" />
        <div className="min-w-0">
          <h1 className="font-display text-3xl leading-tight break-words">{me.displayName}</h1>
          <p className="text-soft mt-1 text-sm break-all">{me.email}</p>
          <p className="bg-tint text-accent mt-2 inline-block rounded-full px-2.5 py-0.5 text-xs font-semibold">
            {t(`roles.${me.role}`)}
          </p>
        </div>
      </section>

      {me.onboardingPending && (
        <section className="border-line bg-surface flex flex-col gap-3 rounded-2xl border p-4">
          <p className="text-sm">{t("pending")}</p>
          <Link href="/onboarding" className="btn-primary">
            {t("finish")}
          </Link>
        </section>
      )}

      <section>
        <h2 className="eyebrow mb-2">{t("preferences")}</h2>
        {!me.onboardingPending && (
          <>
            <PreferenceRow
              icon="globe"
              label={t("locale")}
              options={localeOptions}
              value={me.locale}
              onSave={async (locale) => {
                await updateMe({ locale });
                rememberLocale(locale);
                router.replace("/profile", { locale });
              }}
            />
            <PreferenceRow
              icon="level"
              label={t("level")}
              options={levelOptions}
              value={me.level}
              onSave={async (level) => void (await updateMe({ level }))}
            />
          </>
        )}
        <PreferenceRow
          icon="moon"
          label={t("theme")}
          note={t("themeNote")}
          options={themeOptions}
          value={theme}
          onSave={setTheme}
        />
      </section>

      {me.role === "SUPERADMIN" && (
        <section>
          <h2 className="eyebrow mb-2">{t("admin")}</h2>
          <Link href="/admin" className={ROW_CLASS}>
            <Icon name="grid" className="text-soft size-5" />
            <span className="flex-1 font-medium">{t("adminLink")}</span>
            <Icon name="chevron" className="text-soft size-4" />
          </Link>
        </section>
      )}

      <section>
        <h2 className="eyebrow mb-2">{t("data")}</h2>
        <button
          type="button"
          disabled={pending}
          onClick={() => void run(() => downloadData(t("fileName")))}
          className={ROW_CLASS}
        >
          <Icon name="download" className="text-soft size-5" />
          <span className="flex-1 font-medium">{t("download")}</span>
          <span className="text-soft text-sm">JSON</span>
        </button>
        <Link href="/privacy" className={ROW_CLASS}>
          <Icon name="shield" className="text-soft size-5" />
          <span className="flex-1 font-medium">{t("privacy")}</span>
          <Icon name="chevron" className="text-soft size-4" />
        </Link>
        <Link href="/terms" className={ROW_CLASS}>
          <Icon name="document" className="text-soft size-5" />
          <span className="flex-1 font-medium">{t("terms")}</span>
          <Icon name="chevron" className="text-soft size-4" />
        </Link>
      </section>

      {error && <Alert>{errors(error)}</Alert>}
      <section className="flex flex-col gap-2">
        <button
          type="button"
          disabled={pending}
          onClick={() => void run(signOut)}
          className="btn-outline"
        >
          <Icon name="exit" />
          {t("signOut")}
        </button>
        <button type="button" onClick={onDelete} className="btn text-accent hover:bg-tint text-sm">
          <Icon name="trash" />
          {t("delete")}
        </button>
      </section>
    </div>
  );
}
