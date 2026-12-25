import { Module } from "@nestjs/common";
import { LogWriterService } from "./log-writer.service.js";

/** Aparte para que la configuración de pino pueda recibir el destino `app_logs`. */
@Module({ providers: [LogWriterService], exports: [LogWriterService] })
export class LogWriterModule {}
