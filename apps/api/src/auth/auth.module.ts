import { Module } from "@nestjs/common";
import { ConfigService } from "@nestjs/config";
import { APP_GUARD } from "@nestjs/core";
import { JwtModule } from "@nestjs/jwt";
import { ThrottlerModule } from "@nestjs/throttler";
import type { Env } from "../config/env.js";
import { ACCESS_TOKEN_SECONDS, AccessTokenService } from "./access-token.service.js";
import { AuthController } from "./auth.controller.js";
import { AuthGuard } from "./auth.guard.js";
import { AuthService } from "./auth.service.js";
import { SessionCookies } from "./cookies.js";
import { GoogleStrategy } from "./google.strategy.js";
import { RolesService } from "./roles.service.js";
import { SessionsService } from "./sessions.service.js";

const JWT_ISSUER = "music-api";
const JWT_AUDIENCE = "music-web";

@Module({
  imports: [
    JwtModule.registerAsync({
      inject: [ConfigService],
      useFactory: (config: ConfigService<Env, true>) => ({
        secret: config.get("JWT_ACCESS_SECRET", { infer: true }),
        signOptions: {
          algorithm: "HS256",
          expiresIn: ACCESS_TOKEN_SECONDS,
          issuer: JWT_ISSUER,
          audience: JWT_AUDIENCE,
        },
        // Se fijan al comprobarlo: no se acepta otro algoritmo, ni "none".
        verifyOptions: { algorithms: ["HS256"], issuer: JWT_ISSUER, audience: JWT_AUDIENCE },
      }),
    }),
    ThrottlerModule.forRoot([{ limit: 20, ttl: 60_000 }]),
  ],
  controllers: [AuthController],
  providers: [
    AccessTokenService,
    AuthService,
    GoogleStrategy,
    RolesService,
    SessionCookies,
    SessionsService,
    { provide: APP_GUARD, useClass: AuthGuard },
  ],
  exports: [RolesService, SessionCookies],
})
export class AuthModule {}
