import { Module } from "@nestjs/common";
import { ConfigService } from "@nestjs/config";
import { AuthModule } from "../auth/auth.module.js";
import type { Env } from "../config/env.js";
import { SourcesModule } from "../sources/sources.module.js";
import {
  AdminGeneratorTokenController,
  GeneratorController,
  GeneratorWorksController,
} from "./generator.controller.js";
import { GeneratorTokenGuard } from "./generator-token.guard.js";
import { GeneratorTokenService } from "./generator-token.service.js";
import { GeneratorService } from "./generator.service.js";
import { SheetDeliveryService } from "./sheet-delivery.service.js";
import { WikidataFactsClient } from "./wikidata-facts.js";
import { WIKIDATA_FACTS_API, WorkFactsService } from "./work-facts.service.js";

/** El generador local de fichas (F-22) y los datos básicos de las obras (F-03). */
@Module({
  imports: [AuthModule, SourcesModule],
  controllers: [GeneratorController, GeneratorWorksController, AdminGeneratorTokenController],
  providers: [
    {
      provide: WIKIDATA_FACTS_API,
      inject: [ConfigService],
      useFactory: (config: ConfigService<Env, true>) =>
        new WikidataFactsClient({ contact: config.get("EXTERNAL_API_CONTACT", { infer: true }) }),
    },
    GeneratorTokenService,
    GeneratorTokenGuard,
    GeneratorService,
    SheetDeliveryService,
    WorkFactsService,
  ],
})
export class GeneratorModule {}
