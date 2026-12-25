import { Injectable } from "@nestjs/common";
import { JwtService } from "@nestjs/jwt";
import type { AccessToken } from "@music/schemas";
import { z } from "zod";

export const ACCESS_TOKEN_SECONDS = 15 * 60;

const ClaimsSchema = z.object({ sub: z.uuid(), sid: z.uuid() });

/** JWT de 15 minutos con el usuario y su sesión. Sin rol: se lee en cada petición. */
@Injectable()
export class AccessTokenService {
  constructor(private readonly jwt: JwtService) {}

  issue(userId: string, sessionId: string): AccessToken {
    return {
      accessToken: this.jwt.sign({ sub: userId, sid: sessionId }),
      expiresIn: ACCESS_TOKEN_SECONDS,
    };
  }

  /** null si no es válido o ha caducado. */
  verify(token: string): { userId: string; sessionId: string } | null {
    try {
      const { sub, sid } = ClaimsSchema.parse(this.jwt.verify(token));
      return { userId: sub, sessionId: sid };
    } catch {
      return null;
    }
  }
}
