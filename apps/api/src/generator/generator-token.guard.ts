import { type CanActivate, type ExecutionContext, Injectable } from "@nestjs/common";
import type { Request } from "../common/http.js";
import { unauthorized } from "../common/app-exception.js";
import { GeneratorTokenService } from "./generator-token.service.js";

/**
 * Los endpoints del generador (F-22) solo aceptan su token: una sesión de usuario no es un token
 * del generador y recibe UNAUTHORIZED. A la inversa, el guard de sesión rechaza este token en el
 * resto de la API, porque no es un token de acceso firmado.
 */
@Injectable()
export class GeneratorTokenGuard implements CanActivate {
  constructor(private readonly tokens: GeneratorTokenService) {}

  async canActivate(context: ExecutionContext): Promise<boolean> {
    const request = context.switchToHttp().getRequest<Request>();
    const token = /^Bearer (\S+)$/.exec(request.headers.authorization ?? "")?.[1];
    if (token === undefined || !(await this.tokens.verify(token))) throw unauthorized();
    return true;
  }
}
