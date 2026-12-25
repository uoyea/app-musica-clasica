"use client";

import { useRouter } from "next/navigation";
import { useEffect } from "react";
import { useSession } from "@/lib/use-session";

/** Quien ya ha entrado no necesita la página de acceso. */
export function SignedInRedirect({ to }: { to: string }) {
  const { status } = useSession();
  const router = useRouter();
  useEffect(() => {
    if (status === "user") router.replace(to);
  }, [status, to, router]);
  return null;
}
