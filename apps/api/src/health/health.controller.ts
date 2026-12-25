import { Controller, Get, HttpStatus, Res } from "@nestjs/common";
import { ApiOkResponse, ApiServiceUnavailableResponse, ApiTags } from "@nestjs/swagger";
import type { Health } from "@music/schemas";
import type { Response } from "../common/http.js";
import { Public } from "../auth/auth.decorators.js";
import { HealthService } from "./health.service.js";

// Público: lo consulta quien vigila el servidor, y solo dice si la API y la base responden.
@Public()
@ApiTags("health")
@Controller("health")
export class HealthController {
  constructor(private readonly healthService: HealthService) {}

  @Get()
  @ApiOkResponse({ description: "La API y la base de datos responden" })
  @ApiServiceUnavailableResponse({ description: "La base de datos no responde" })
  async check(@Res({ passthrough: true }) response: Response): Promise<Health> {
    const health = await this.healthService.check();
    if (health.status === "error") response.status(HttpStatus.SERVICE_UNAVAILABLE);
    return health;
  }
}
