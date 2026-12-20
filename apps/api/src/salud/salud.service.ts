import { Injectable, Logger } from "@nestjs/common";
import type { Salud } from "@musica/esquemas";
import { PrismaService } from "../prisma/prisma.service.js";

@Injectable()
export class SaludService {
  readonly #log = new Logger(SaludService.name);

  constructor(private readonly prisma: PrismaService) {}

  async comprobar(): Promise<Salud> {
    try {
      await this.prisma.$queryRaw`SELECT 1`;
      return { estado: "ok", baseDeDatos: "ok" };
    } catch (error) {
      this.#log.error("La base de datos no responde", error);
      return { estado: "error", baseDeDatos: "error" };
    }
  }
}
