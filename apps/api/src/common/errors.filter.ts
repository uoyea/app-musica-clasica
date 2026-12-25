import {
  type ArgumentsHost,
  Catch,
  type ExceptionFilter,
  HttpException,
  HttpStatus,
} from "@nestjs/common";
import type { ErrorCode, ErrorResponse } from "@music/schemas";
import type { Response } from "./http.js";
import { AppException } from "./app-exception.js";

const CODE_BY_STATUS: Partial<Record<number, ErrorCode>> = {
  [HttpStatus.UNAUTHORIZED]: "UNAUTHORIZED",
  [HttpStatus.FORBIDDEN]: "FORBIDDEN",
  [HttpStatus.NOT_FOUND]: "NOT_FOUND",
  [HttpStatus.TOO_MANY_REQUESTS]: "RATE_LIMITED",
};

/** Estado de los errores de Nest y de los del lector de JSON (cuerpo roto o demasiado grande). */
function statusOf(exception: unknown): number {
  if (exception instanceof HttpException) return exception.getStatus();
  const status = (exception as { status?: unknown } | null)?.status;
  return typeof status === "number" && status >= 400 && status < 500 ? status : 500;
}

/**
 * Toda respuesta de error es `{ code }`. Los detalles de un fallo interno solo van al log: pino-http
 * los recoge de `response.err` y escribe una sola línea con la ruta, el estado y la traza (F-18).
 */
@Catch()
export class ErrorsFilter implements ExceptionFilter {
  catch(exception: unknown, host: ArgumentsHost): void {
    const response = host.switchToHttp().getResponse<Response>();
    const status = statusOf(exception);
    let code: ErrorCode;
    if (exception instanceof AppException) {
      code = exception.code;
    } else if (status >= 500) {
      code = "INTERNAL_ERROR";
      Object.assign(response, {
        err: exception instanceof Error ? exception : new Error(String(exception)),
      });
    } else {
      code = CODE_BY_STATUS[status] ?? "VALIDATION_ERROR";
    }
    response.status(status).json({ code } satisfies ErrorResponse);
  }
}
