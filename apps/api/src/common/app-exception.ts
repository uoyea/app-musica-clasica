import { HttpException, HttpStatus } from "@nestjs/common";
import type { ErrorCode } from "@music/schemas";

/** Error con el código estable que recibe la web. */
export class AppException extends HttpException {
  constructor(
    readonly code: ErrorCode,
    status: HttpStatus,
  ) {
    super(code, status);
  }
}

export const unauthorized = () => new AppException("UNAUTHORIZED", HttpStatus.UNAUTHORIZED);
export const forbidden = () => new AppException("FORBIDDEN", HttpStatus.FORBIDDEN);
export const validationError = () => new AppException("VALIDATION_ERROR", HttpStatus.BAD_REQUEST);
