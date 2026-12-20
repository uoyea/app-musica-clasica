"use client";

import { useEffect } from "react";

/** Registra el service worker. En desarrollo no, para no servir páginas antiguas. */
export function RegisterSw() {
  useEffect(() => {
    if (process.env.NODE_ENV !== "production" || !("serviceWorker" in navigator)) return;
    navigator.serviceWorker.register("/sw.js").catch((error: unknown) => {
      console.error("No se ha podido registrar el service worker", error);
    });
  }, []);
  return null;
}
