import { type CanActivate, type ExecutionContext, HttpStatus, Injectable } from "@nestjs/common";
import { Reflector } from "@nestjs/core";
import type { EffectiveRole } from "@music/schemas";
import { AppException, forbidden, unauthorized } from "../common/app-exception.js";
import { AccessTokenService } from "./access-token.service.js";
import {
  ALLOWS_PENDING,
  type AuthenticatedRequest,
  IS_PUBLIC,
  REQUIRED_ROLE,
} from "./auth.decorators.js";
import { RolesService } from "./roles.service.js";
import { SessionsService } from "./sessions.service.js";

/**
 * Guard global: todo endpoint exige sesión y textos aceptados salvo que diga lo contrario. La
 * sesión y el rol se leen de la base de datos en cada petición, así que cerrar la sesión, borrar la
 * cuenta o quitar un rol tiene efecto inmediato.
 */
@Injectable()
export class AuthGuard implements CanActivate {
  constructor(
    private readonly reflector: Reflector,
    private readonly tokens: AccessTokenService,
    private readonly sessions: SessionsService,
    private readonly roles: RolesService,
  ) {}

  async canActivate(context: ExecutionContext): Promise<boolean> {
    if (this.#metadata<boolean>(IS_PUBLIC, context)) return true;

    const request = context.switchToHttp().getRequest<AuthenticatedRequest>();
    const token = /^Bearer (\S+)$/.exec(request.headers.authorization ?? "")?.[1];
    const claims = token === undefined ? null : this.tokens.verify(token);
    if (claims === null) throw unauthorized();
    const user = await this.sessions.findActiveUser(claims.sessionId, claims.userId);
    if (user === null) throw unauthorized();

    if (user.legalAcceptedAt === null && !this.#metadata<boolean>(ALLOWS_PENDING, context)) {
      throw new AppException("ONBOARDING_REQUIRED", HttpStatus.FORBIDDEN);
    }

    const role = this.roles.effectiveRole(user);
    const required = this.#metadata<EffectiveRole>(REQUIRED_ROLE, context) ?? "LISTENER";
    if (!this.roles.isAtLeast(role, required)) throw forbidden();

    request.auth = { ...claims, role };
    return true;
  }

  #metadata<T>(key: string, context: ExecutionContext): T | undefined {
    return this.reflector.getAllAndOverride<T | undefined>(key, [
      context.getHandler(),
      context.getClass(),
    ]);
  }
}
