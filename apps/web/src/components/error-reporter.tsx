"use client";

import { useEffect } from "react";
import { reportClientError } from "@/lib/client-errors";

/** Envía a la API los errores del navegador, también de quien no ha entrado (F-18). */
export function ErrorReporter() {
  useEffect(() => {
    const onError = (event: ErrorEvent) =>
      reportClientError(event.error ?? event.message, "window.onerror");
    const onRejection = (event: PromiseRejectionEvent) =>
      reportClientError(event.reason, "unhandledrejection");
    window.addEventListener("error", onError);
    window.addEventListener("unhandledrejection", onRejection);
    return () => {
      window.removeEventListener("error", onError);
      window.removeEventListener("unhandledrejection", onRejection);
    };
  }, []);
  return null;
}
