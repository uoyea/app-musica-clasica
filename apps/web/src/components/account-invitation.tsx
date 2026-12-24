import { useTranslations } from "next-intl";
import { Link } from "@/i18n/navigation";
import { GoogleButton } from "./google-button";
import { Icon, type IconName } from "./icon";

const BENEFITS = [
  ["analyse", "search"],
  ["recommendations", "compass"],
  ["diary", "document"],
  ["statistics", "chart"],
  ["level", "level"],
] as const satisfies readonly (readonly [string, IconName])[];

/** Qué se gana con una cuenta y el botón para entrar. Lo reutiliza cada funcionalidad que la pide. */
export function AccountInvitation({
  returnTo,
  headingLevel: Heading = "h2",
}: {
  returnTo?: string;
  headingLevel?: "h1" | "h2";
}) {
  const t = useTranslations("Account");
  return (
    <section className="flex w-full max-w-md flex-col gap-5">
      <div className="text-center lg:text-left">
        <Heading className="font-display text-4xl leading-tight lg:text-5xl">
          {t("invitation.title")}
        </Heading>
        <p className="text-soft mt-3">{t("invitation.intro")}</p>
      </div>
      <ul>
        {BENEFITS.map(([key, icon]) => (
          <li key={key} className="border-line flex items-start gap-3.5 border-t py-3">
            <span className="bg-tint text-accent flex size-10 shrink-0 items-center justify-center rounded-full">
              <Icon name={icon} />
            </span>
            <div>
              <p className="font-semibold">{t(`invitation.benefits.${key}.title`)}</p>
              <p className="text-soft mt-0.5 text-sm">{t(`invitation.benefits.${key}.text`)}</p>
            </div>
          </li>
        ))}
      </ul>
      <GoogleButton returnTo={returnTo} />
      <p className="text-soft text-center text-xs leading-relaxed lg:text-left">
        {t.rich("invitation.privacy", {
          link: (chunks) => (
            <Link href="/privacy" className="link">
              {chunks}
            </Link>
          ),
        })}
      </p>
    </section>
  );
}
