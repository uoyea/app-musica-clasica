"use client";

import type { ErrorCode } from "@music/schemas";
import { useState } from "react";
import { ApiError } from "./session";

/** Ejecuta una acción contra la API, de una en una, y recoge el código si falla. */
export function useAction() {
  const [pending, setPending] = useState(false);
  const [error, setError] = useState<ErrorCode | null>(null);

  async function run(action: () => Promise<void>): Promise<void> {
    if (pending) return;
    setPending(true);
    setError(null);
    try {
      await action();
    } catch (cause) {
      setError(cause instanceof ApiError ? cause.code : "INTERNAL_ERROR");
    } finally {
      setPending(false);
    }
  }
  return { pending, error, run };
}
