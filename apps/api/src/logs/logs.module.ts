import { randomUUID } from "node:crypto";
import { Module } from "@nestjs/common";
import { ConfigService } from "@nestjs/config";
import { LoggerModule } from "nestjs-pino";
import pino from "pino";
import type { Options } from "pino-http";
import type { AuthenticatedRequest } from "../auth/auth.decorators.js";
import type { Env } from "../config/env.js";
import { LogRetentionService } from "./log-retention.service.js";
import { LogWriterModule } from "./log-writer.module.js";
import { LogWriterService } from "./log-writer.service.js";
import { AdminLogsController, ClientLogsController } from "./logs.controller.js";
import { LogsService } from "./logs.service.js";
import { redactSecrets, stripQuery } from "./redact.js";

type RawRequest = { id?: unknown; method?: string; url?: string };
type RawError = { name?: unknown; message?: unknown; stack?: unknown };

/** Salida de la consola: legible en desarrollo, JSON en producción, donde no está pino-pretty. */
async function consoleStream(): Promise<pino.DestinationStream> {
  if (process.env.NODE_ENV !== "production") {
    try {
      const { default: pretty } = await import("pino-pretty");
      return pretty({ colorize: process.stdout.isTTY, translateTime: "SYS:HH:MM:ss" });
    } catch {
      // Sin dependencias de desarrollo: JSON.
    }
  }
  return pino.destination(1);
}

/**
 * Logs con identificador de petición (F-18). Van a la consola y a `app_logs`; el código sigue
 * usando el logger de Nest. Nunca se registran cabeceras, cookies, IP, cuerpos ni parámetros.
 */
async function pinoHttpOptions(
  config: ConfigService<Env, true>,
  writer: LogWriterService,
): Promise<Options> {
  const consoleLevel = config.get("LOG_LEVEL", { infer: true });
  const streams: pino.StreamEntry[] = [{ level: "info", stream: writer.stream }];
  if (consoleLevel !== "silent")
    streams.push({ level: consoleLevel, stream: await consoleStream() });

  return {
    level: "info",
    stream: pino.multistream(streams),
    // Siempre nuestro: no se acepta uno que llegue en la petición.
    genReqId: () => randomUUID(),
    serializers: {
      req: (req: RawRequest) => ({
        id: req.id,
        method: req.method,
        url: stripQuery(req.url ?? ""),
      }),
      res: (res: { statusCode?: number }) => ({ statusCode: res.statusCode }),
      err: (err: RawError) => ({
        type: typeof err.name === "string" ? err.name : "Error",
        message: redactSecrets(String(err.message ?? "")),
        stack: typeof err.stack === "string" ? redactSecrets(err.stack) : undefined,
      }),
    },
    hooks: {
      logMethod(args, method) {
        const clean = args.map((arg) => (typeof arg === "string" ? redactSecrets(arg) : arg));
        method.apply(this, clean as Parameters<typeof method>);
      },
    },
    // Las respuestas 4xx son información: son peticiones mal hechas y no se guardan.
    customLogLevel: (_req, res) => (res.statusCode >= 500 ? "error" : "info"),
    customErrorMessage: (_req, _res, error) => redactSecrets(error.message),
    customSuccessObject: (req, _res, value: object) => ({ ...value, ...requestFields(req) }),
    customErrorObject: (req, _res, _error, value: object) => ({ ...value, ...requestFields(req) }),
  };
}

/** La ruta sin parámetros (`/api/admin/users/:id/role`) y quién hizo la petición. */
function requestFields(req: unknown) {
  const { route, auth } = req as AuthenticatedRequest & { route?: { path?: unknown } };
  return {
    route: typeof route?.path === "string" ? route.path : undefined,
    userId: auth?.userId,
  };
}

@Module({
  imports: [
    LogWriterModule,
    LoggerModule.forRootAsync({
      imports: [LogWriterModule],
      inject: [ConfigService, LogWriterService],
      useFactory: async (config: ConfigService<Env, true>, writer: LogWriterService) => ({
        pinoHttp: await pinoHttpOptions(config, writer),
      }),
    }),
  ],
  controllers: [ClientLogsController, AdminLogsController],
  providers: [LogsService, LogRetentionService],
})
export class LogsModule {}
