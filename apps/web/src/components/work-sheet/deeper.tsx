"use client";

import type { ReactNode } from "react";
import { useEffect, useRef } from "react";
import { useSession } from "@/lib/use-session";

/**
 * Un bloque «Profundizar» (F-03): plegado, y desplegado para un oyente EXPERT. Es un `<details>`:
 * se abre y se cierra sin JavaScript. El nivel llega con la sesión, en el navegador, y solo se
 * aplica una vez para no deshacer lo que haga la persona.
 */
export function Deeper({ label, children }: { label: string; children: ReactNode }) {
  const session = useSession();
  const details = useRef<HTMLDetailsElement>(null);
  const applied = useRef(false);

  useEffect(() => {
    if (applied.current || session.status === "loading") return;
    applied.current = true;
    if (session.status === "user" && session.me.level === "EXPERT" && details.current) {
      details.current.open = true;
    }
  }, [session]);

  return (
    <details ref={details} className="group border-line rounded-xl border px-4 py-3">
      <summary className="focus-ring cursor-pointer rounded-sm font-semibold">{label}</summary>
      <div className="mt-3 flex flex-col gap-3">{children}</div>
    </details>
  );
}
