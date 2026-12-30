import { Module } from "@nestjs/common";
import { ConfigModule } from "@nestjs/config";
import { AdminModule } from "./admin/admin.module.js";
import { AiModule } from "./ai/ai.module.js";
import { AuthModule } from "./auth/auth.module.js";
import { CatalogModule } from "./catalog/catalog.module.js";
import { validateEnv } from "./config/env.js";
import { FacetsModule } from "./facets/facets.module.js";
import { GeneratorModule } from "./generator/generator.module.js";
import { SheetsModule } from "./sheets/sheets.module.js";
import { HealthModule } from "./health/health.module.js";
import { LogsModule } from "./logs/logs.module.js";
import { PrismaModule } from "./prisma/prisma.module.js";
import { SearchModule } from "./search/search.module.js";
import { SourcesModule } from "./sources/sources.module.js";
import { UsersModule } from "./users/users.module.js";

@Module({
  imports: [
    ConfigModule.forRoot({ isGlobal: true, envFilePath: "../../.env", validate: validateEnv }),
    PrismaModule,
    LogsModule,
    AuthModule,
    UsersModule,
    HealthModule,
    AdminModule,
    CatalogModule,
    SearchModule,
    FacetsModule,
    SheetsModule,
    AiModule,
    SourcesModule,
    GeneratorModule,
  ],
})
export class AppModule {}
