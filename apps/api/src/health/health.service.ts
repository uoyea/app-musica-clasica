import { Injectable, Logger } from "@nestjs/common";
import type { Health } from "@music/schemas";
import { PrismaService } from "../prisma/prisma.service.js";

@Injectable()
export class HealthService {
  readonly #logger = new Logger(HealthService.name);

  constructor(private readonly prisma: PrismaService) {}

  async check(): Promise<Health> {
    try {
      await this.prisma.$queryRaw`SELECT 1`;
      return { status: "ok", database: "ok" };
    } catch (error) {
      this.#logger.error("La base de datos no responde", error);
      return { status: "error", database: "error" };
    }
  }
}
