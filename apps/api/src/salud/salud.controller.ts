import { Controller, Get, ServiceUnavailableException } from "@nestjs/common";
import { ApiOkResponse, ApiServiceUnavailableResponse, ApiTags } from "@nestjs/swagger";
import type { Salud } from "@musica/esquemas";
import { SaludService } from "./salud.service.js";

@ApiTags("salud")
@Controller("salud")
export class SaludController {
  constructor(private readonly servicio: SaludService) {}

  @Get()
  @ApiOkResponse({ description: "La API y la base de datos responden" })
  @ApiServiceUnavailableResponse({ description: "La base de datos no responde" })
  async comprobar(): Promise<Salud> {
    const salud = await this.servicio.comprobar();
    if (salud.estado === "error") throw new ServiceUnavailableException(salud);
    return salud;
  }
}
