import { createHash, randomBytes } from "node:crypto";
import { createServer, type IncomingMessage, type Server, type ServerResponse } from "node:http";
import type { AddressInfo } from "node:net";

/** Lo que devuelve Google sobre una persona (OpenID Connect). */
export interface GoogleUser {
  sub: string;
  email: string;
  email_verified: boolean;
  name?: string;
  picture?: string;
}

interface AuthRequest {
  redirectUri: string;
  state: string;
  codeChallenge: string;
}

const PATHS = {
  authorize: "/o/oauth2/v2/auth",
  choose: "/o/oauth2/v2/auth/choose",
  token: "/token",
  userinfo: "/v3/userinfo",
};

const escapeHtml = (value: string) =>
  value
    .replaceAll("&", "&amp;")
    .replaceAll("<", "&lt;")
    .replaceAll(">", "&gt;")
    .replaceAll('"', "&quot;");

/**
 * Google falso para probar el acceso sin red ni cuentas reales. Comprueba lo que comprobaría el de
 * verdad (cliente, secreto, dirección de vuelta, PKCE y códigos de un solo uso), así que los tests
 * fallan si la API deja de enviarlo bien.
 */
export class FakeGoogle {
  /** Quién entra la próxima vez. */
  nextUser: GoogleUser = { sub: "sub-0", email: "ana@example.test", email_verified: true };
  /** Simula que la persona cancela. */
  deny = false;

  readonly #codes = new Map<string, AuthRequest & { user: GoogleUser }>();
  readonly #tokens = new Map<string, GoogleUser>();
  readonly #server: Server;
  readonly #clientId: string;
  readonly #clientSecret: string;
  readonly #interactive: boolean;
  #baseUrl = "";

  private constructor(clientId: string, clientSecret: string, interactive: boolean) {
    this.#clientId = clientId;
    this.#clientSecret = clientSecret;
    this.#interactive = interactive;
    this.#server = createServer((req, res) => void this.#handle(req, res));
  }

  /** Con `interactive`, enseña un formulario para elegir quién entra (E2E). */
  static async start(
    clientId: string,
    clientSecret: string,
    { interactive = false } = {},
  ): Promise<FakeGoogle> {
    const google = new FakeGoogle(clientId, clientSecret, interactive);
    await new Promise<void>((resolve, reject) => {
      google.#server.once("error", reject);
      google.#server.listen(0, "127.0.0.1", resolve);
    });
    google.#baseUrl = `http://127.0.0.1:${(google.#server.address() as AddressInfo).port}`;
    return google;
  }

  /** Variables para que la API use este servidor. */
  env() {
    return {
      GOOGLE_AUTHORIZATION_URL: this.#baseUrl + PATHS.authorize,
      GOOGLE_TOKEN_URL: this.#baseUrl + PATHS.token,
      GOOGLE_USERINFO_URL: this.#baseUrl + PATHS.userinfo,
    };
  }

  close(): Promise<void> {
    this.#server.closeAllConnections();
    return new Promise((resolve) => this.#server.close(() => resolve()));
  }

  async #handle(req: IncomingMessage, res: ServerResponse): Promise<void> {
    const url = new URL(req.url ?? "/", this.#baseUrl);
    const route = `${req.method} ${url.pathname}`;
    if (route === `GET ${PATHS.authorize}`) this.#authorize(url.searchParams, res);
    else if (route === `POST ${PATHS.choose}`) this.#choose(await readForm(req), res);
    else if (route === `POST ${PATHS.token}`) this.#token(await readForm(req), res);
    else if (route === `GET ${PATHS.userinfo}`) this.#userinfo(req, url, res);
    else res.writeHead(404).end();
  }

  #authorize(params: URLSearchParams, res: ServerResponse): void {
    const request = {
      redirectUri: params.get("redirect_uri") ?? "",
      state: params.get("state") ?? "",
      codeChallenge: params.get("code_challenge") ?? "",
    };
    if (
      params.get("client_id") !== this.#clientId ||
      params.get("response_type") !== "code" ||
      params.get("code_challenge_method") !== "S256" ||
      Object.values(request).includes("")
    ) {
      res.writeHead(400).end("invalid_request");
      return;
    }
    if (this.#interactive) this.#renderForm(request, res);
    else this.#redirectBack(request, this.deny ? null : this.nextUser, res);
  }

  #redirectBack(request: AuthRequest, user: GoogleUser | null, res: ServerResponse): void {
    const back = new URL(request.redirectUri);
    back.searchParams.set("state", request.state);
    if (user === null) {
      back.searchParams.set("error", "access_denied");
    } else {
      const code = randomBytes(16).toString("hex");
      this.#codes.set(code, { ...request, user });
      back.searchParams.set("code", code);
    }
    res.writeHead(302, { Location: back.toString() }).end();
  }

  #renderForm(request: AuthRequest, res: ServerResponse): void {
    const hidden = Object.entries(request)
      .map(([name, value]) => `<input type="hidden" name="${name}" value="${escapeHtml(value)}">`)
      .join("");
    res.writeHead(200, { "Content-Type": "text/html; charset=utf-8" })
      .end(`<!doctype html><html lang="es"><title>Google falso</title>
<h1>Google falso</h1><form method="post" action="${PATHS.choose}">${hidden}
<label>Id <input name="sub"></label><label>Correo <input name="email"></label>
<label>Nombre <input name="name"></label><label>Foto <input name="picture"></label>
<label><input type="checkbox" name="verified" checked> Verificado</label>
<button name="action" value="allow">Continuar</button>
<button name="action" value="deny">Cancelar</button></form></html>`);
  }

  #choose(form: URLSearchParams, res: ServerResponse): void {
    const text = (name: string) => form.get(name) ?? "";
    const user = {
      sub: text("sub"),
      email: text("email"),
      email_verified: form.has("verified"),
      ...(text("name") && { name: text("name") }),
      ...(text("picture") && { picture: text("picture") }),
    };
    this.#redirectBack(
      {
        redirectUri: text("redirectUri"),
        state: text("state"),
        codeChallenge: text("codeChallenge"),
      },
      text("action") === "deny" ? null : user,
      res,
    );
  }

  #token(body: URLSearchParams, res: ServerResponse): void {
    const code = body.get("code") ?? "";
    const pending = this.#codes.get(code);
    this.#codes.delete(code); // un solo uso
    const challenge = createHash("sha256")
      .update(body.get("code_verifier") ?? "")
      .digest("base64url");
    if (
      pending === undefined ||
      body.get("grant_type") !== "authorization_code" ||
      body.get("client_id") !== this.#clientId ||
      body.get("client_secret") !== this.#clientSecret ||
      body.get("redirect_uri") !== pending.redirectUri ||
      challenge !== pending.codeChallenge
    ) {
      sendJson(res, 400, { error: "invalid_grant" });
      return;
    }
    const accessToken = randomBytes(16).toString("hex");
    this.#tokens.set(accessToken, pending.user);
    sendJson(res, 200, { access_token: accessToken, token_type: "Bearer", expires_in: 3600 });
  }

  #userinfo(req: IncomingMessage, url: URL, res: ServerResponse): void {
    const bearer = req.headers.authorization?.replace(/^Bearer /, "");
    const user = this.#tokens.get(bearer ?? url.searchParams.get("access_token") ?? "");
    if (user === undefined) sendJson(res, 401, { error: "invalid_token" });
    else sendJson(res, 200, user);
  }
}

async function readForm(req: IncomingMessage): Promise<URLSearchParams> {
  let data = "";
  for await (const chunk of req.setEncoding("utf8")) data += chunk;
  return new URLSearchParams(data);
}

function sendJson(res: ServerResponse, status: number, body: unknown): void {
  res.writeHead(status, { "Content-Type": "application/json" }).end(JSON.stringify(body));
}
