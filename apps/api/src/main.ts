import "reflect-metadata";
import { ConfigService } from "@nestjs/config";
import { NestFactory } from "@nestjs/core";
import { DocumentBuilder, SwaggerModule } from "@nestjs/swagger";
import { AppModule } from "./app.module.js";
import type { Entorno } from "./config/entorno.js";

const app = await NestFactory.create(AppModule);
app.enableShutdownHooks();

const documento = new DocumentBuilder().setTitle("API").setVersion("0.0.0").build();
SwaggerModule.setup("docs", app, () => SwaggerModule.createDocument(app, documento));

const config = app.get<ConfigService<Entorno, true>>(ConfigService);
await app.listen(config.get("API_PORT", { infer: true }));
