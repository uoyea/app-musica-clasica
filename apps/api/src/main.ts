import "reflect-metadata";
import { ConfigService } from "@nestjs/config";
import { NestFactory } from "@nestjs/core";
import type { NestExpressApplication } from "@nestjs/platform-express";
import { DocumentBuilder, SwaggerModule } from "@nestjs/swagger";
import { AppModule } from "./app.module.js";
import type { Env } from "./config/env.js";
import { configureApp } from "./configure-app.js";

// Los logs del arranque esperan a que pino esté listo.
const app = await NestFactory.create<NestExpressApplication>(AppModule, { bufferLogs: true });
configureApp(app);

const document = new DocumentBuilder().setTitle("API").setVersion("0.0.0").addBearerAuth().build();
SwaggerModule.setup("docs", app, () => SwaggerModule.createDocument(app, document));

const config = app.get<ConfigService<Env, true>>(ConfigService);
await app.listen(config.get("API_PORT", { infer: true }));
