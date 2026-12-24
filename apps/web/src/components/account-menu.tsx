"use client";

import { useTranslations } from "next-intl";
import { Link } from "@/i18n/navigation";
import { useSession } from "@/lib/use-session";
import { Avatar } from "./avatar";
import { GoogleButton } from "./google-button";

/** En la cabecera: la foto, que lleva al perfil, o el botón para entrar. */
export function AccountMenu() {
  const t = useTranslations("Account");
  const session = useSession();
  if (session.status === "visitor") return <GoogleButton compact />;
  if (session.status !== "user") {
    // Guarda el sitio del botón: si no, al aparecer movería el selector de idioma bajo el dedo.
    return (
      <span className="invisible">
        <GoogleButton compact />
      </span>
    );
  }
  return (
    <Link href="/profile" aria-label={t("yourAccount")} className="focus-ring flex rounded-full">
      <Avatar
        name={session.me.displayName}
        url={session.me.avatarUrl}
        className="size-10 text-sm"
      />
    </Link>
  );
}
