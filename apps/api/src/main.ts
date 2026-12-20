import "reflect-metadata";
import { ConfigService } from "@nestjs/config";
import { NestFactory } from "@nestjs/core";
import { DocumentBuilder, SwaggerModule } from "@nestjs/swagger";
import { AppModule } from "./app.module.js";
import type { Env } from "./config/env.js";

const app = await NestFactory.create(AppModule);
app.enableShutdownHooks();

const document = new DocumentBuilder().setTitle("API").setVersion("0.0.0").build();
SwaggerModule.setup("docs", app, () => SwaggerModule.createDocument(app, document));

const config = app.get<ConfigService<Env, true>>(ConfigService);
await app.listen(config.get("API_PORT", { infer: true }));
