import { fileURLToPath } from "node:url";
import { type LlmModels, OllamaProvider } from "@music/ai";
import { HttpGeneratorApi } from "./api-client.js";
import { loadConfig } from "./config.js";
import { combinations, loadEvaluationWorks, runEvaluation } from "./evaluation.js";
import { checkOllama } from "./ollama-check.js";
import { saveReport } from "./report.js";

/**
 * `pnpm generator:evaluate [candidato…]` (F-22): genera fichas de prueba con cada combinación de
 * candidatos y las guarda en `evaluations/`, sin enviarlas. Sin candidatos, usa el de redactar y
 * el de repasar de `.env`. La consola nunca enseña el token.
 */
const log = (line: string) => console.log(`[${new Date().toLocaleTimeString("es")}] ${line}`);
const stop = (message: string): never => {
  console.error(message);
  process.exit(1);
};

const args = process.argv.slice(2);
if (args.length > 0) {
  try {
    combinations(args);
  } catch (error) {
    stop((error as Error).message);
  }
}
let config: ReturnType<typeof loadConfig>;
try {
  // Con candidatos, los dos primeros ocupan el lugar de los modelos de `.env`, y se validan igual.
  config = loadConfig({
    ...process.env,
    ...(args.length >= 2
      ? { GENERATOR_WRITER_MODEL: args[0], GENERATOR_REVIEWER_MODEL: args[1] }
      : {}),
  });
} catch (error) {
  stop((error as Error).message);
}
const candidates = args.length > 0 ? args : [config!.models.writer, config!.models.reviewer];
try {
  combinations(candidates);
} catch (error) {
  stop((error as Error).message);
}

const problems = await checkOllama(config!.ollamaUrl, candidates);
if (problems.length > 0) {
  stop(`No se puede empezar:\n${problems.map((problem) => `- ${problem}`).join("\n")}`);
}

const works = await loadEvaluationWorks();
const plan = combinations(candidates);
log(
  `Evaluación de ${candidates.join(", ")}: ${plan.length} combinaciones de ${works.length} obras. No se entrega nada.`,
);

const now = new Date();
const pad = (value: number) => String(value).padStart(2, "0");
const stamp = `${now.getFullYear()}-${pad(now.getMonth() + 1)}-${pad(now.getDate())}_${pad(now.getHours())}-${pad(now.getMinutes())}`;
try {
  const report = await runEvaluation({
    api: new HttpGeneratorApi({ baseUrl: config!.apiUrl, token: config!.token }),
    works,
    candidates,
    provider: (model) => {
      const all: LlmModels = { WRITE: model, LIGHT: model, VISION: model };
      return new OllamaProvider({ url: config!.ollamaUrl, models: all });
    },
    log,
  });
  // En la raíz del proyecto, que no se sube al repositorio (.gitignore).
  const root = fileURLToPath(new URL("../../../evaluations/", import.meta.url));
  const folder = await saveReport(root, stamp, report);
  log(`Hecho. Las fichas y el resumen están en ${folder}`);
} catch (error) {
  stop(`La evaluación se ha parado: ${(error as Error).message}`);
}
