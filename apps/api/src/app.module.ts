import { Module } from "@nestjs/common";
import { ConfigModule } from "@nestjs/config";
import { validarEntorno } from "./config/entorno.js";
import { PrismaModule } from "./prisma/prisma.module.js";
import { SaludModule } from "./salud/salud.module.js";

@Module({
  imports: [
    ConfigModule.forRoot({ isGlobal: true, envFilePath: "../../.env", validate: validarEntorno }),
    PrismaModule,
    SaludModule,
  ],
})
export class AppModule {}
