import { LEGAL_DATE, LEGAL_VERSION } from "@music/schemas";
import { getFormatter, getTranslations } from "next-intl/server";
import { connection } from "next/server";
import type { ReactNode } from "react";
import { readLegalOwner } from "@/config/server-env";
import { Link } from "@/i18n/navigation";

const external = (href: string) =>
  function ExternalLink(chunks: ReactNode) {
    return (
      <a href={href} rel="noopener noreferrer" className="link">
        {chunks}
      </a>
    );
  };

/**
 * Privacidad o Condiciones. Cada apartado es una lista de párrafos en los archivos de textos. Si
 * cambian, cambian también su versión y su fecha (packages/schemas/src/legal.ts).
 */
export async function LegalDocument({ document }: { document: "privacy" | "terms" }) {
  // El responsable se lee al servir la página, no al compilarla.
  await connection();
  const owner = readLegalOwner();
  const t = await getTranslations("Legal");
  const format = await getFormatter();
  const sections = t.raw(`${document}.sections`) as Record<string, { body: string[] }>;
  const date = format.dateTime(new Date(LEGAL_DATE), { dateStyle: "long", timeZone: "UTC" });
  const values = {
    owner: owner.name,
    email: owner.email,
    b: (chunks: ReactNode) => <strong>{chunks}</strong>,
    mail: (chunks: ReactNode) => (
      <a href={`mailto:${owner.email}`} className="link">
        {chunks}
      </a>
    ),
    profile: (chunks: ReactNode) => (
      <Link href="/profile" className="link">
        {chunks}
      </Link>
    ),
    privacy: (chunks: ReactNode) => (
      <Link href="/privacy" className="link">
        {chunks}
      </Link>
    ),
    aepd: external("https://www.aepd.es"),
    google: external("https://policies.google.com/privacy"),
  };

  return (
    <main className="mx-auto flex w-full max-w-6xl flex-1 flex-col gap-10 px-6 py-10 sm:px-8 lg:flex-row lg:gap-14">
      <nav aria-label={t("contents")} className="lg:sticky lg:top-8 lg:w-64 lg:self-start">
        <p className="eyebrow mb-2">{t("contents")}</p>
        <ol className="text-soft text-sm">
          {Object.keys(sections).map((key) => (
            <li key={key}>
              <a href={`#${key}`} className="focus-ring hover:text-text block rounded-sm py-1.5">
                {t(`${document}.sections.${key}.title` as never)}
              </a>
            </li>
          ))}
        </ol>
      </nav>
      <article className="max-w-2xl min-w-0">
        <p className="eyebrow">{t("eyebrow")}</p>
        <h1 className="font-display mt-2 text-4xl leading-tight sm:text-5xl">
          {t(`${document}.title`)}
        </h1>
        <p className="text-soft mt-2 mb-6 text-sm">
          {t("version", { version: LEGAL_VERSION, date })}
        </p>
        {Object.entries(sections).map(([key, { body }]) => (
          <section key={key} id={key} className="border-line scroll-mt-6 border-t py-6">
            <h2 className="font-display text-2xl">
              {t(`${document}.sections.${key}.title` as never)}
            </h2>
            {body.map((_, index) => (
              <p key={index} className="mt-3 leading-relaxed">
                {t.rich(`${document}.sections.${key}.body.${index}` as never, values as never)}
              </p>
            ))}
          </section>
        ))}
      </article>
    </main>
  );
}
