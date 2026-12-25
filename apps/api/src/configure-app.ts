import { StandardSchemaValidationPipe } from "@nestjs/common";
import { ConfigService } from "@nestjs/config";
import type { NestExpressApplication } from "@nestjs/platform-express";
import cookieParser from "cookie-parser";
import helmet from "helmet";
import { validationError } from "./common/app-exception.js";
import { ErrorsFilter } from "./common/errors.filter.js";
import type { Env } from "./config/env.js";

/** Configuración HTTP común a main.ts y a los tests, para que prueben la misma API. */
export function configureApp(app: NestExpressApplication): void {
  const config = app.get<ConfigService<Env, true>>(ConfigService);
  app.enableShutdownHooks();
  app.set("trust proxy", config.get("TRUST_PROXY", { infer: true }));
  app.use(helmet());
  app.use(cookieParser(config.get("COOKIE_SECRET", { infer: true })));
  app.setGlobalPrefix("api", { exclude: ["health"] });
  app.useGlobalPipes(new StandardSchemaValidationPipe({ exceptionFactory: validationError }));
  app.useGlobalFilters(new ErrorsFilter());
}
