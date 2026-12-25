"use client";

import { useEffect, useRef } from "react";
import { usePathname, useRouter } from "@/i18n/navigation";
import { useSession } from "@/lib/use-session";

/** Páginas que una cuenta pendiente necesita: los textos y los controles de su cuenta. */
const EXEMPT: readonly string[] = ["/onboarding", "/privacy", "/terms", "/profile"];

/**
 * Quien dejó la bienvenida a medias la ve otra vez al abrir la app. Solo una vez por carga: si sale
 * de ella puede navegar como un visitante.
 */
export function OnboardingGate() {
  const session = useSession();
  const pathname = usePathname();
  const router = useRouter();
  const checked = useRef(false);

  useEffect(() => {
    if (session.status !== "user" || checked.current) return;
    checked.current = true;
    if (session.me.onboardingPending && !EXEMPT.includes(pathname)) {
      const returnTo = window.location.pathname + window.location.search;
      router.replace({ pathname: "/onboarding", query: { returnTo } });
    }
  }, [session, pathname, router]);
  return null;
}
