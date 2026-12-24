import { type ExecutionContext, SetMetadata, createParamDecorator } from "@nestjs/common";
import type { EffectiveRole } from "@music/schemas";
import type { Request } from "../common/http.js";

export const IS_PUBLIC = "auth:public";
export const ALLOWS_PENDING = "auth:pending";
export const REQUIRED_ROLE = "auth:role";

/**
 * Endpoint sin sesión. Todos los demás la exigen por defecto, así que cada uso es una decisión de
 * seguridad y se justifica en un comentario.
 */
export const Public = () => SetMetadata(IS_PUBLIC, true);

/** Endpoint que también puede usar una cuenta que aún no ha aceptado los textos. */
export const AllowPendingOnboarding = () => SetMetadata(ALLOWS_PENDING, true);

/** Rol mínimo. Se acumulan: el SuperAdmin puede lo de un Admin, y este lo de un Oyente. */
export const RequireRole = (role: EffectiveRole) => SetMetadata(REQUIRED_ROLE, role);

export interface AuthContext {
  userId: string;
  /** La familia de tokens de la sesión. */
  sessionId: string;
  role: EffectiveRole;
}

export interface AuthenticatedRequest extends Request {
  auth?: AuthContext;
}

/** Quién hace la petición, según su sesión. Nunca se usa un id que llegue en la petición. */
export const CurrentUser = createParamDecorator((_data: unknown, context: ExecutionContext) => {
  const { auth } = context.switchToHttp().getRequest<AuthenticatedRequest>();
  if (auth === undefined) throw new Error("CurrentUser no se puede usar en un endpoint público");
  return auth;
});
