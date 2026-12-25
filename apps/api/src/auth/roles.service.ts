import { Injectable } from "@nestjs/common";
import { ConfigService } from "@nestjs/config";
import { EFFECTIVE_ROLES, type EffectiveRole } from "@music/schemas";
import type { Env } from "../config/env.js";
import type { User } from "../generated/prisma/client.js";

@Injectable()
export class RolesService {
  readonly #superadminEmail: string;

  constructor(config: ConfigService<Env, true>) {
    this.#superadminEmail = config.get("SUPERADMIN_EMAIL", { infer: true });
  }

  /**
   * El SuperAdmin sale de la configuración del servidor, no de la base de datos. El correo guardado
   * siempre está en minúsculas y verificado por Google.
   */
  /** En minúsculas, como se guarda el correo. */
  get superadminEmail(): string {
    return this.#superadminEmail;
  }

  effectiveRole(user: Pick<User, "email" | "role">): EffectiveRole {
    return user.email === this.#superadminEmail ? "SUPERADMIN" : user.role;
  }

  isAtLeast(role: EffectiveRole, required: EffectiveRole): boolean {
    return EFFECTIVE_ROLES.indexOf(role) >= EFFECTIVE_ROLES.indexOf(required);
  }
}
