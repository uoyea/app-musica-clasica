import { type LlmModels, OllamaProvider } from "@music/ai";
import { HttpGeneratorApi } from "./api-client.js";
import { loadConfig } from "./config.js";
import { checkOllama } from "./ollama-check.js";
import type { Llms } from "./pipeline.js";
import { PROMPT_VERSION } from "./prompts.js";
import { Runner } from "./runner.js";

/**
 * `pnpm generator:start` (F-22): genera en este PC, con Ollama, las fichas que esperan en la cola.
 * La consola nunca enseña el token.
 */
const log = (line: string) => console.log(`[${new Date().toLocaleTimeString("es")}] ${line}`);

let config: ReturnType<typeof loadConfig>;
try {
  config = loadConfig(process.env);
} catch (error) {
  console.error((error as Error).message);
  process.exit(1);
}

const models = config.models;
const problems = await checkOllama(config.ollamaUrl, [
  models.writer,
  models.reviewer,
  models.translator,
]);
if (problems.length > 0) {
  console.error(`No se puede empezar:\n${problems.map((problem) => `- ${problem}`).join("\n")}`);
  process.exit(1);
}

const provider = (model: string) => {
  const all: LlmModels = { WRITE: model, LIGHT: model, VISION: model };
  return new OllamaProvider({ url: config.ollamaUrl, models: all });
};
const llms: Llms = {
  writer: provider(models.writer),
  reviewer: provider(models.reviewer),
  translator: provider(models.translator),
};

const runner = new Runner({
  api: new HttpGeneratorApi({ baseUrl: config.apiUrl, token: config.token }),
  llms,
  log,
});

// Ctrl+C: libera las reservas, para que las obras vuelvan a la cola sin esperar a que caduquen.
process.once("SIGINT", () => {
  log("Parando: libero las reservas…");
  void runner.stop().finally(() => process.exit(130));
});

log(
  `API ${config.apiUrl}. Redacta ${models.writer}, repasa ${models.reviewer} y traduce ${models.translator} (instrucciones ${PROMPT_VERSION}).`,
);
try {
  await runner.run();
} catch (error) {
  console.error(`El generador se ha parado: ${(error as Error).message}`);
  process.exit(1);
}
