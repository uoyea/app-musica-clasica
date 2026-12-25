import { type CanActivate, type ExecutionContext, Injectable } from "@nestjs/common";
import { CSRF_HEADER, CSRF_HEADER_VALUE } from "@music/schemas";
import type { Request } from "../common/http.js";
import { forbidden } from "../common/app-exception.js";

/** Para los endpoints que actúan con la cookie: otra web no puede enviar esta cabecera. */
@Injectable()
export class CsrfGuard implements CanActivate {
  canActivate(context: ExecutionContext): boolean {
    const request = context.switchToHttp().getRequest<Request>();
    if (request.headers[CSRF_HEADER] !== CSRF_HEADER_VALUE) throw forbidden();
    return true;
  }
}
