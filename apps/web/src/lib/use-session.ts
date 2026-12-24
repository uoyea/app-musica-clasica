"use client";

import { useSyncExternalStore } from "react";
import { LOADING, type SessionState, getSession, subscribe } from "./session";

export function useSession(): SessionState {
  return useSyncExternalStore(subscribe, getSession, () => LOADING);
}
