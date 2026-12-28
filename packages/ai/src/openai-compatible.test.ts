import { describe, expect, it, vi } from "vitest";
import { z } from "zod";
import {
  LlmInvalidResponseError,
  LlmQuotaError,
  createCloudflareProvider,
  createGroqProvider,
  responseJsonSchema,
} from "./index.js";

const KEY = "gsk_clave-secreta-de-prueba";
const ACCOUNT = "0123456789abcdef0123456789abcdef";
const MODELS = { WRITE: "modelo-w", LIGHT: "modelo-l", VISION: "modelo-v" };
const NOW = new Date("2026-12-28T10:00:00Z");
const PROMPT = "Notas privadas del diario de Ana";

const schema = z.object({ title: z.string() });
const request = {
  kind: "WRITE" as const,
  system: "Devuelve el título",
  prompt: PROMPT,
  schema,
  maxOutputTokens: 300,
};

function completion(content: string | null, usage = { prompt_tokens: 120, completion_tokens: 40 }) {
  return {
    id: "chatcmpl-1",
    object: "chat.completion",
    model: "otro-nombre",
    choices: [{ index: 0, message: { role: "assistant", content }, finish_reason: "stop" }],
    usage: { ...usage, total_tokens: usage.prompt_tokens + usage.completion_tokens },
  };
}

function json(body: unknown, status = 200, headers: Record<string, string> = {}): Response {
  return new Response(JSON.stringify(body), {
    status,
    headers: { "content-type": "application/json", ...headers },
  });
}

/** Un `fetch` falso que responde siempre lo mismo y guarda las llamadas. */
function fakeFetch(response: () => Response | Promise<Response>) {
  return vi.fn<typeof fetch>(async () => response());
}

function groq(fetchImpl: typeof fetch, timeoutMs?: number) {
  return createGroqProvider({
    apiKey: KEY,
    models: MODELS,
    fetch: fetchImpl,
    now: () => NOW,
    ...(timeoutMs === undefined ? {} : { timeoutMs }),
  });
}

function sentBody(fetchMock: ReturnType<typeof fakeFetch>): Record<string, unknown> {
  const init = fetchMock.mock.calls[0]?.[1];
  return JSON.parse(String(init?.body)) as Record<string, unknown>;
}

async function failure(promise: Promise<unknown>): Promise<Error> {
  const error = await promise.then(
    () => undefined,
    (e: unknown) => e,
  );
  if (!(error instanceof Error)) throw new Error("Se esperaba un error");
  return error;
}

describe("Groq", () => {
  it("devuelve el dato validado con el modelo pedido y los tokens gastados", async () => {
    const llm = groq(fakeFetch(() => json(completion('{"title":"Quinta"}'))));

    expect(llm.name).toBe("groq");
    expect(await llm.generate(request)).toEqual({
      data: { title: "Quinta" },
      model: "modelo-w",
      inputTokens: 120,
      outputTokens: 40,
    });
  });

  it("envía instrucciones y datos por separado, con el esquema en modo estricto", async () => {
    const fetchMock = fakeFetch(() => json(completion('{"title":"Quinta"}')));
    await groq(fetchMock).generate(request);

    const [url, init] = fetchMock.mock.calls[0] ?? [];
    expect(url).toBe("https://api.groq.com/openai/v1/chat/completions");
    expect(init?.method).toBe("POST");
    expect(new Headers(init?.headers).get("authorization")).toBe(`Bearer ${KEY}`);
    expect(init?.signal).toBeInstanceOf(AbortSignal);
    expect(sentBody(fetchMock)).toEqual({
      model: "modelo-w",
      messages: [
        { role: "system", content: "Devuelve el título" },
        { role: "user", content: PROMPT },
      ],
      response_format: {
        type: "json_schema",
        json_schema: { name: "response", strict: true, schema: responseJsonSchema(schema) },
      },
      max_completion_tokens: 300,
    });
  });

  it("manda las imágenes al modelo de VISION como data URL", async () => {
    const fetchMock = fakeFetch(() => json(completion('{"title":"Disco"}')));
    await groq(fetchMock).generate({
      ...request,
      kind: "LIGHT",
      images: [{ mediaType: "image/jpeg", base64: "QUJD" }],
    });

    const body = sentBody(fetchMock);
    expect(body.model).toBe("modelo-v");
    expect(body.messages).toEqual([
      { role: "system", content: "Devuelve el título" },
      {
        role: "user",
        content: [
          { type: "text", text: PROMPT },
          { type: "image_url", image_url: { url: "data:image/jpeg;base64,QUJD" } },
        ],
      },
    ]);
  });

  it.each([
    ["no es JSON", "no es json"],
    ["no cumple el esquema", '{"title":5}'],
    ["viene vacía", null],
  ])("una respuesta que %s no es válida y lleva lo gastado", async (_, content) => {
    const error = await failure(groq(fakeFetch(() => json(completion(content)))).generate(request));

    expect(error).toBeInstanceOf(LlmInvalidResponseError);
    expect((error as LlmInvalidResponseError).usage).toEqual({
      model: "modelo-w",
      inputTokens: 120,
      outputTokens: 40,
    });
  });

  it("con un 429 indica cuándo se puede volver a intentar", async () => {
    const error = await failure(
      groq(fakeFetch(() => json({ error: {} }, 429, { "retry-after": "30" }))).generate(request),
    );

    expect(error).toBeInstanceOf(LlmQuotaError);
    expect((error as LlmQuotaError).retryAt).toEqual(new Date("2026-12-28T10:00:30Z"));
  });

  it("con un 429 sin tiempo de espera, espera un minuto", async () => {
    const error = await failure(groq(fakeFetch(() => json({}, 429))).generate(request));
    expect((error as LlmQuotaError).retryAt).toEqual(new Date("2026-12-28T10:01:00Z"));
  });

  it.each([
    ["un 404", () => json({ error: { message: "x" } }, 404)],
    ["el código model_not_found", () => json({ error: { code: "model_not_found" } }, 400)],
  ])("con %s el modelo ya no existe", async (_, response) => {
    const error = await failure(groq(fakeFetch(response)).generate(request));
    expect(error).toMatchObject({ name: "LlmUnavailableError", reason: "MODEL_NOT_FOUND" });
  });

  it("con otro error HTTP no está disponible", async () => {
    const error = await failure(groq(fakeFetch(() => json({}, 503))).generate(request));
    expect(error).toMatchObject({ reason: "HTTP_ERROR", status: 503 });
  });

  it("si no responde a tiempo, corta la petición", async () => {
    const hanging = vi.fn<typeof fetch>(
      (_url, init) =>
        new Promise((_resolve, reject) => {
          init?.signal?.addEventListener("abort", () => reject(init.signal?.reason));
        }),
    );
    const error = await failure(groq(hanging, 10).generate(request));
    expect(error).toMatchObject({ reason: "TIMEOUT" });
  });

  it("si falla la red, no está disponible", async () => {
    const error = await failure(
      groq(
        fakeFetch(() => {
          throw new TypeError("fetch failed");
        }),
      ).generate(request),
    );
    expect(error).toMatchObject({ reason: "NETWORK" });
  });

  it("si responde algo que no es una respuesta de chat, no está disponible", async () => {
    const error = await failure(groq(fakeFetch(() => json({ ok: true }))).generate(request));
    expect(error).toMatchObject({ reason: "BAD_RESPONSE" });
  });

  it("los errores no llevan la clave, el texto enviado ni la respuesta", async () => {
    const responses = [
      () => json({ error: { message: `${PROMPT} ${KEY}` } }, 500),
      () => json(completion(`{"title":5,"x":"${PROMPT}"}`)),
      () => json({ error: { message: PROMPT } }, 429),
    ];
    for (const response of responses) {
      const error = await failure(groq(fakeFetch(response)).generate(request));
      expect(error).toBeInstanceOf(Error);
      const text = `${error.message} ${String(error.stack)} ${JSON.stringify(error)}`;
      expect(text).not.toContain(PROMPT);
      expect(text).not.toContain(KEY);
    }
  });
});

describe("Cloudflare", () => {
  const cloudflare = (fetchImpl: typeof fetch) =>
    createCloudflareProvider({
      accountId: ACCOUNT,
      apiToken: KEY,
      models: MODELS,
      fetch: fetchImpl,
    });

  it("llama a su endpoint compatible y pide el esquema sin modo estricto, que no garantiza", async () => {
    const fetchMock = fakeFetch(() => json(completion('{"title":"Quinta"}')));
    const llm = cloudflare(fetchMock);

    expect(llm.name).toBe("cloudflare");
    expect((await llm.generate(request)).data).toEqual({ title: "Quinta" });
    const [url, init] = fetchMock.mock.calls[0] ?? [];
    expect(url).toBe(
      `https://api.cloudflare.com/client/v4/accounts/${ACCOUNT}/ai/v1/chat/completions`,
    );
    expect(new Headers(init?.headers).get("authorization")).toBe(`Bearer ${KEY}`);
    expect(sentBody(fetchMock).response_format).toEqual({
      type: "json_schema",
      json_schema: { name: "response", schema: responseJsonSchema(schema) },
    });
  });

  it("rechaza un id de cuenta que no es el de Cloudflare", () => {
    expect(() =>
      createCloudflareProvider({ accountId: "../otra", apiToken: KEY, models: MODELS }),
    ).toThrow("CLOUDFLARE_ACCOUNT_ID");
  });
});
