import { AccessTokenSchema, CSRF_HEADER, CSRF_HEADER_VALUE } from "@music/schemas";
import request, { type Response } from "supertest";
import type { GoogleUser } from "./fake-google.ts";
import type { TestApi } from "./test-api.ts";

export const CSRF = { [CSRF_HEADER]: CSRF_HEADER_VALUE };

let counter = 0;
/** Una persona distinta de Google cada vez. */
export function googleUser(overrides: Partial<GoogleUser> = {}): GoogleUser {
  const n = ++counter;
  return {
    sub: `sub-${n}`,
    email: `persona${n}@example.test`,
    email_verified: true,
    name: `Persona ${n}`,
    ...overrides,
  };
}

/** Una IP distinta cada vez, para que el límite de peticiones no mezcle unos tests con otros. */
export function newIp(): string {
  const n = ++counter;
  return `10.${(n >> 16) & 255}.${(n >> 8) & 255}.${n & 255}`;
}

function setCookies(response: Response): string[] {
  return (response.headers["set-cookie"] as unknown as string[] | undefined) ?? [];
}

/** La cabecera Set-Cookie completa de una cookie. */
export function setCookieOf(response: Response, name: string): string | undefined {
  return setCookies(response).find((cookie) => cookie.startsWith(`${name}=`));
}

/** `nombre=valor`, listo para la cabecera Cookie. */
export function cookiePair(response: Response, name: string): string {
  return setCookieOf(response, name)?.split(";", 1)[0] ?? "";
}

interface SignInOptions {
  query?: Record<string, string>;
  headers?: Record<string, string>;
}

interface SignInResult {
  callback: Response;
  /** Adónde lleva la API al terminar. */
  location: string;
  refreshCookie: string;
}

/** El acceso completo, como lo haría un navegador. */
export async function signIn(
  api: TestApi,
  user: GoogleUser,
  options: SignInOptions = {},
): Promise<SignInResult> {
  api.google.nextUser = user;
  const server = api.app.getHttpServer();
  const ip = newIp();
  const start = await request(server)
    .get("/api/auth/google")
    .query(options.query ?? {})
    .set("X-Forwarded-For", ip)
    .expect(302);
  const atGoogle = await fetch(start.headers.location!, { redirect: "manual" });
  const back = new URL(atGoogle.headers.get("location")!);
  const { Cookie: extraCookie, ...headers } = options.headers ?? {};
  const callback = await request(server)
    .get(back.pathname + back.search)
    .set("X-Forwarded-For", ip)
    .set("Cookie", [cookiePair(start, "oauth_state"), extraCookie].filter(Boolean).join("; "))
    .set(headers)
    .expect(302);
  return {
    callback,
    location: callback.headers.location!,
    refreshCookie: cookiePair(callback, "refresh_token"),
  };
}

export function refresh(api: TestApi, cookie: string) {
  return request(api.app.getHttpServer())
    .post("/api/auth/refresh")
    .set("X-Forwarded-For", newIp())
    .set("Cookie", cookie)
    .set(CSRF);
}

export function logout(api: TestApi, cookie: string) {
  return request(api.app.getHttpServer())
    .post("/api/auth/logout")
    .set("X-Forwarded-For", newIp())
    .set("Cookie", cookie)
    .set(CSRF);
}

export function bearer(accessToken: string) {
  return { Authorization: `Bearer ${accessToken}` };
}

/** Entra y obtiene un token de acceso. Con `accept`, además acepta los textos. */
export async function openSession(
  api: TestApi,
  user: GoogleUser = googleUser(),
  { accept = true } = {},
) {
  const { refreshCookie } = await signIn(api, user);
  const response = await refresh(api, refreshCookie).expect(200);
  const auth = bearer(AccessTokenSchema.parse(response.body).accessToken);
  if (accept) {
    await request(api.app.getHttpServer())
      .post("/api/users/me/onboarding")
      .set(auth)
      .send({ legalAccepted: true });
  }
  const account = await api.prisma.user.findUniqueOrThrow({ where: { googleSubject: user.sub } });
  return { user, auth, cookie: cookiePair(response, "refresh_token"), id: account.id };
}

/**
 * Simula que han pasado más de los 30 segundos de margen (ADR 0008) desde que se cambiaron los
 * tokens de refresco de un usuario.
 */
export async function passReuseGrace(api: TestApi, userId: string): Promise<void> {
  await api.prisma.$executeRaw`
    UPDATE sessions SET rotated_at = rotated_at - interval '31 seconds'
    WHERE user_id = ${userId}::uuid AND rotated_at IS NOT NULL`;
}
