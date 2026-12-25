"use client";

import type { ErrorCode } from "@music/schemas";
import { useCallback, useEffect, useState } from "react";
import { ApiError } from "./session";

export type ApiState<T> =
  { status: "loading" } | { status: "ready"; data: T } | { status: "error"; code: ErrorCode };

/**
 * Carga datos de la API y los vuelve a pedir cuando cambia `key` o con `reload`. Si llega una
 * respuesta vieja después de una nueva, se descarta.
 */
export function useApi<T>(load: () => Promise<T>, key: string) {
  const [state, setState] = useState<ApiState<T>>({ status: "loading" });
  const [version, setVersion] = useState(0);

  useEffect(() => {
    // Mientras llega lo nuevo, se sigue viendo lo anterior.
    let current = true;
    load().then(
      (data) => current && setState({ status: "ready", data }),
      (error: unknown) =>
        current &&
        setState({
          status: "error",
          code: error instanceof ApiError ? error.code : "INTERNAL_ERROR",
        }),
    );
    return () => {
      current = false;
    };
    // `load` cambia en cada render; lo que decide si hay que volver a pedir es `key`.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [key, version]);

  const reload = useCallback(() => {
    setState((previous) => (previous.status === "error" ? { status: "loading" } : previous));
    setVersion((n) => n + 1);
  }, []);
  return { state, reload };
}
