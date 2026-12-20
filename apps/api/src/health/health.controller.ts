import { Controller, Get, ServiceUnavailableException } from "@nestjs/common";
import { ApiOkResponse, ApiServiceUnavailableResponse, ApiTags } from "@nestjs/swagger";
import type { Health } from "@music/schemas";
import { HealthService } from "./health.service.js";

@ApiTags("health")
@Controller("health")
export class HealthController {
  constructor(private readonly healthService: HealthService) {}

  @Get()
  @ApiOkResponse({ description: "La API y la base de datos responden" })
  @ApiServiceUnavailableResponse({ description: "La base de datos no responde" })
  async check(): Promise<Health> {
    const health = await this.healthService.check();
    if (health.status === "error") throw new ServiceUnavailableException(health);
    return health;
  }
}
