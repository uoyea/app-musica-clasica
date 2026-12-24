import type { Me } from "@music/schemas";
import { beforeEach, describe, expect, it, vi } from "vitest";

const ME: Me = {
  email: "ana@example.test",
  displayName: "Ana",
  avatarUrl: null,
  role: "LISTENER",
  locale: "es",
  level: "BEGINNER",
  onboardingPending: false,
};

const json = (body: unknown, status = 200) => new Response(JSON.stringify(body), { status });
const token = (accessToken: string) => json({ accessToken, expiresIn: 900 });

type Handler = (path: string, init: RequestInit) => Response | Promise<Response>;

/** Carga el módulo limpio, con un navegador simulado. */
async function load(handler: Handler, cookie = "has_session=1") {
  vi.resetModules();
  const calls: { path: string; init: RequestInit }[] = [];
  const lock = vi.fn((_name: string, run: () => Promise<unknown>) => run());
  vi.stubGlobal("document", { cookie });
  vi.stubGlobal("navigator", { locks: { request: lock } });
  vi.stubGlobal("fetch", async (path: string, init: RequestInit = {}) => {
    calls.push({ path, init });
    return handler(path, init);
  });
  const session = await import("./session");
  const paths = () => calls.map((call) => call.path);
  const settled = () =>
    new Promise((resolve) => {
      const stop = session.subscribe(() => {
        if (session.getSession().status === "loading") return;
        resolve(session.getSession());
        queueMicrotask(() => stop());
      });
    });
  return { session, calls, paths, settled, lock };
}

const authorization = (init: RequestInit) => new Headers(init.headers).get("Authorization");

beforeEach(() => {
  vi.unstubAllGlobals();
});

describe("sesión en el navegador", () => {
  it("sin sesión no hace ninguna petición", async () => {
    const { settled, paths } = await load(() => json({}, 500), "locale=ca");
    expect(await settled()).toEqual({ status: "visitor" });
    expect(paths()).toEqual([]);
  });

  it("con sesión pide el token con la cabecera contra CSRF y carga el perfil", async () => {
    const { settled, calls, lock } = await load((path) =>
      path.endsWith("/refresh") ? token("t1") : json(ME),
    );
    expect(await settled()).toEqual({ status: "user", me: ME });
    expect(calls.map((call) => call.path)).toEqual(["/api/auth/refresh", "/api/users/me"]);
    expect(new Headers(calls[0]!.init.headers).get("x-csrf-protection")).toBe("1");
    expect(authorization(calls[1]!.init)).toBe("Bearer t1");
    // Entre pestañas nunca hay dos renovaciones a la vez.
    expect(lock).toHaveBeenCalledTimes(1);
  });

  it("si la sesión ha caducado, es un visitante", async () => {
    const { settled } = await load(() => json({ code: "UNAUTHORIZED" }, 401));
    expect(await settled()).toEqual({ status: "visitor" });
  });

  it.each([429, 500])("un fallo %i no cierra la sesión: se puede reintentar", async (status) => {
    let fails = true;
    const { session, settled } = await load((path) => {
      if (fails) return json({ code: "RATE_LIMITED" }, status);
      return path.endsWith("/refresh") ? token("t1") : json(ME);
    });
    expect(await settled()).toEqual({ status: "error" });
    fails = false;
    await session.loadSession();
    expect(session.getSession()).toEqual({ status: "user", me: ME });
  });

  it("varias peticiones a la vez comparten una sola renovación", async () => {
    const { session, paths } = await load((path) =>
      path.endsWith("/refresh") ? token("t1") : json(ME),
    );
    await Promise.all([session.apiFetch("/api/a"), session.apiFetch("/api/b")]);
    expect(paths().filter((path) => path.endsWith("/refresh"))).toHaveLength(1);
  });

  it("si el token caduca, lo renueva una vez y repite la petición", async () => {
    let refreshes = 0;
    const { session, calls } = await load((path, init) => {
      if (path.endsWith("/refresh")) return token(`t${++refreshes}`);
      return authorization(init) === "Bearer t2" ? json(ME) : json({ code: "UNAUTHORIZED" }, 401);
    });
    const response = await session.apiFetch("/api/x", { method: "PATCH", body: "{}" });
    expect(response.status).toBe(200);
    expect(calls.at(-1)!.init).toMatchObject({ method: "PATCH", body: "{}" });
  });

  it("los errores llevan el código de la API, y uno desconocido es general", async () => {
    let code = "ALREADY_ONBOARDED";
    const { session } = await load((path) =>
      path.endsWith("/refresh") ? token("t1") : json({ code }, 409),
    );
    await expect(session.apiFetch("/api/x")).rejects.toMatchObject({ code });
    code = "NUEVO";
    await expect(session.apiFetch("/api/x")).rejects.toMatchObject({ code: "INTERNAL_ERROR" });
  });

  it("al salir cierra la sesión en el servidor y olvida el token", async () => {
    const { session, settled, calls, lock } = await load((path) => {
      if (path.endsWith("/refresh")) return token("t1");
      return path.endsWith("/logout") ? new Response(null, { status: 204 }) : json(ME);
    });
    await settled();
    await session.signOut();
    expect(session.getSession()).toEqual({ status: "visitor" });
    expect(calls.at(-1)!.path).toBe("/api/auth/logout");
    expect(new Headers(calls.at(-1)!.init.headers).get("x-csrf-protection")).toBe("1");
    expect(lock).toHaveBeenCalledTimes(2);
  });

  it("si el servidor no confirma el cierre, no dice que ha salido", async () => {
    const { session, settled } = await load((path) => {
      if (path.endsWith("/refresh")) return token("t1");
      return path.endsWith("/logout") ? json({ code: "INTERNAL_ERROR" }, 500) : json(ME);
    });
    await settled();
    await expect(session.signOut()).rejects.toMatchObject({ code: "INTERNAL_ERROR" });
    expect(session.getSession().status).toBe("user");
  });
});
