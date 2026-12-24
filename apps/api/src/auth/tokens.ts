import { createHash, randomBytes } from "node:crypto";

const REFRESH_TOKEN = /^[\w-]{43}$/;

/** 256 bits aleatorios: imposible de adivinar. */
export function generateRefreshToken(): string {
  return randomBytes(32).toString("base64url");
}

/** Lo que se guarda. Sin sal: el token ya es aleatorio, no una contraseña. */
export function hashToken(token: string): string {
  return createHash("sha256").update(token).digest("hex");
}

/** Descarta lo que no tiene forma de token antes de consultar la base de datos. */
export function isRefreshToken(value: unknown): value is string {
  return typeof value === "string" && REFRESH_TOKEN.test(value);
}
