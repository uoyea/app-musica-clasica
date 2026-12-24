import { MAX_EMAIL_LENGTH, type SignInError } from "@music/schemas";
import { z } from "zod";

const MAX_DISPLAY_NAME = 100;
const MAX_AVATAR_URL = 2048;
const AVATAR_DOMAIN = "googleusercontent.com";

const GoogleUserInfoSchema = z.object({
  sub: z.string().min(1).max(255),
  email: z.string().toLowerCase().max(MAX_EMAIL_LENGTH).pipe(z.email()),
  name: z.string().optional().catch(undefined),
  picture: z.unknown().optional(),
});

export interface GoogleProfile {
  subject: string;
  email: string;
  displayName: string;
  avatarUrl: string | null;
}

export type GoogleResult = { ok: true; profile: GoogleProfile } | { ok: false; error: SignInError };

/** Valida lo que dice Google de la persona. Sin correo verificado no se entra. */
export function parseGoogleProfile(json: unknown): GoogleResult {
  const result = GoogleUserInfoSchema.safeParse(json);
  if (!result.success) return { ok: false, error: "AUTH_PROVIDER_FAILED" };
  if ((json as { email_verified?: unknown }).email_verified !== true) {
    return { ok: false, error: "EMAIL_NOT_VERIFIED" };
  }
  const { sub, email, name, picture } = result.data;
  return {
    ok: true,
    profile: {
      subject: sub,
      email,
      displayName: cleanName(name ?? "") || cleanName(email.split("@", 1)[0]!),
      avatarUrl: toAvatarUrl(picture),
    },
  };
}

function cleanName(name: string): string {
  return name
    .replace(/[\p{Cc}\s]+/gu, " ")
    .trim()
    .slice(0, MAX_DISPLAY_NAME)
    .trim();
}

/** Solo se aceptan fotos de los servidores de imágenes de Google. */
function toAvatarUrl(picture: unknown): string | null {
  if (typeof picture !== "string" || picture.length > MAX_AVATAR_URL || !URL.canParse(picture)) {
    return null;
  }
  const { protocol, hostname, port, username, password, href } = new URL(picture);
  const isGoogle = hostname === AVATAR_DOMAIN || hostname.endsWith(`.${AVATAR_DOMAIN}`);
  const isPlain = protocol === "https:" && port === "" && username === "" && password === "";
  return isGoogle && isPlain && href.length <= MAX_AVATAR_URL ? href : null;
}
