import { describe, expect, it, vi } from "vitest";
import { z } from "zod";
import {
  LlmInvalidResponseError,
  LlmUnavailableError,
  OLLAMA_CONTEXT_TOKENS,
  OllamaProvider,
  isLocalUrl,
} from "./index.js";

const MODELS = { WRITE: "modelo-w", LIGHT: "modelo-l", VISION: "modelo-v" };
const request = {
  kind: "WRITE" as const,
  system: "Devuelve el título",
  prompt: "Fragmentos de la obra",
  schema: z.object({ title: z.string() }),
  maxOutputTokens: 300,
};

/** Lo que responde `/api/chat` sin streaming. */
function chat(content: string, doneReason = "stop") {
  return {
    model: "modelo-w",
    message: { role: "assistant", content },
    done: true,
    done_reason: doneReason,
    prompt_eval_count: 120,
    eval_count: 40,
  };
}

const json = (body: unknown, status = 200) =>
  new Response(JSON.stringify(body), { status, headers: { "content-type": "application/json" } });

function ollama(response: () => Response | Promise<Response>) {
  const fetchMock = vi.fn<typeof fetch>(async () => response());
  const provider = new OllamaProvider({
    url: "http://localhost:11434",
    models: MODELS,
    fetch: fetchMock,
  });
  return { provider, fetchMock };
}

describe("Ollama (F-22)", () => {
  it("usa su API propia: esquema, ventana amplia y sin razonamiento", async () => {
    const { provider, fetchMock } = ollama(() => json(chat('{"title":"Quinta"}')));
    const result = await provider.generate(request);
    expect(result).toEqual({
      data: { title: "Quinta" },
      model: "modelo-w",
      inputTokens: 120,
      outputTokens: 40,
    });
    const [url, init] = fetchMock.mock.calls[0]!;
    expect(url).toBe("http://localhost:11434/api/chat");
    const body = JSON.parse(String(init?.body)) as Record<string, unknown>;
    expect(body).toMatchObject({
      model: "modelo-w",
      stream: false,
      // El razonamiento se come la ventana y deja la respuesta vacía.
      think: false,
      format: { type: "object" },
      options: { num_ctx: OLLAMA_CONTEXT_TOKENS, num_predict: 300 },
      messages: [
        { role: "system", content: "Devuelve el título" },
        { role: "user", content: "Fragmentos de la obra" },
      ],
    });
  });

  it("una respuesta cortada o que no cumple el esquema no es válida", async () => {
    for (const reply of [chat('{"title":', "length"), chat('{"titulo":"Quinta"}')]) {
      const { provider } = ollama(() => json(reply));
      const error = await provider.generate(request).catch((caught: unknown) => caught);
      expect(error).toBeInstanceOf(LlmInvalidResponseError);
      expect((error as LlmInvalidResponseError).usage.outputTokens).toBe(40);
    }
  });

  it("sin el modelo, con un error o sin respuesta, Ollama no está disponible", async () => {
    const cases: [() => Response | Promise<Response>, string][] = [
      [() => json({ error: "model 'modelo-w' not found" }, 404), "MODEL_NOT_FOUND"],
      [() => json({ error: "fallo" }, 500), "HTTP_ERROR"],
      [() => json({ nada: true }), "BAD_RESPONSE"],
      [() => Promise.reject(new TypeError("fetch failed")), "NETWORK"],
    ];
    for (const [response, reason] of cases) {
      const { provider } = ollama(response);
      await expect(provider.generate(request)).rejects.toMatchObject({
        constructor: LlmUnavailableError,
        reason,
      });
    }
  });

  it("solo acepta direcciones del propio PC", () => {
    for (const url of ["http://localhost:11434", "http://127.0.0.1:11434", "http://[::1]:11434"]) {
      expect(isLocalUrl(url)).toBe(true);
    }
    for (const url of ["http://192.168.1.20:11434", "https://ollama.example.com", "no-es-url"]) {
      expect(isLocalUrl(url)).toBe(false);
    }
    expect(() => new OllamaProvider({ url: "http://192.168.1.20:11434", models: MODELS })).toThrow(
      "localhost",
    );
  });
});
