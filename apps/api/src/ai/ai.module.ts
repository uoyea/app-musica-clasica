import { Module } from "@nestjs/common";
import { ConfigService } from "@nestjs/config";
import type { Env } from "../config/env.js";
import { aiRouterConfig } from "./ai-config.js";
import { AiUsageService } from "./ai-usage.service.js";
import { AI_ROUTER_CONFIG, AiService } from "./ai.service.js";

/** Sin endpoints: lo usan los módulos que generan contenido. */
@Module({
  providers: [
    {
      provide: AI_ROUTER_CONFIG,
      inject: [ConfigService],
      useFactory: (config: ConfigService<Env, true>) =>
        aiRouterConfig({
          AI_FAKE: config.get("AI_FAKE", { infer: true }),
          GROQ_API_KEY: config.get("GROQ_API_KEY", { infer: true }),
          CLOUDFLARE_ACCOUNT_ID: config.get("CLOUDFLARE_ACCOUNT_ID", { infer: true }),
          CLOUDFLARE_API_TOKEN: config.get("CLOUDFLARE_API_TOKEN", { infer: true }),
        }),
    },
    AiUsageService,
    AiService,
  ],
  exports: [AiService],
})
export class AiModule {}
