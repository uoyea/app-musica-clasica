import { StandardSchemaValidationPipe } from "@nestjs/common";
import { ConfigService } from "@nestjs/config";
import type { NestExpressApplication } from "@nestjs/platform-express";
import { SHEET_CONTENT_LIMITS } from "@music/schemas";
import cookieParser from "cookie-parser";
import helmet from "helmet";
import { Logger } from "nestjs-pino";
import { validationError } from "./common/app-exception.js";
import { ErrorsFilter } from "./common/errors.filter.js";
import type { Env } from "./config/env.js";

const JSON_TYPE = /^application\/json\s*(;|$)/i;
/** Solo la entrega de una ficha del generador puede pasar del límite normal de 100 KB (F-22). */
const isGeneratorJson = (request: { url?: string; headers: Record<string, unknown> }) =>
  (request.url ?? "").startsWith("/api/generator/") &&
  JSON_TYPE.test(String(request.headers["content-type"] ?? ""));

/** Configuración HTTP común a main.ts y a los tests, para que prueben la misma API. */
export function configureApp(app: NestExpressApplication): void {
  const config = app.get<ConfigService<Env, true>>(ConfigService);
  // El logger de Nest escribe a través de pino: consola y app_logs (F-18).
  app.useLogger(app.get(Logger));
  app.enableShutdownHooks();
  app.set("trust proxy", config.get("TRUST_PROXY", { infer: true }));
  app.use(helmet());
  // Dos lectores de JSON: el primero, con 1 MB, solo lee lo del generador; el segundo, con el
  // límite por defecto, lo demás. Un cuerpo ya leído no se vuelve a leer.
  app.useBodyParser("json", { limit: SHEET_CONTENT_LIMITS.deliveryBytes, type: isGeneratorJson });
  app.useBodyParser("json");
  app.use(cookieParser(config.get("COOKIE_SECRET", { infer: true })));
  app.setGlobalPrefix("api", { exclude: ["health"] });
  app.useGlobalPipes(new StandardSchemaValidationPipe({ exceptionFactory: validationError }));
  app.useGlobalFilters(new ErrorsFilter());
}
