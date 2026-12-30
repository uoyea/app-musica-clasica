import { Controller, Get, Header } from "@nestjs/common";
import { ApiTags } from "@nestjs/swagger";
import type { FacetList } from "@music/schemas";
import { Public } from "../auth/auth.decorators.js";
import { FacetsService } from "./facets.service.js";

@ApiTags("search")
@Controller("facets")
export class FacetsController {
  constructor(private readonly facets: FacetsService) {}

  // Público, como la búsqueda (F-02): enseña cuántas obras del catálogo tienen cada valor, que se
  // puede leer sin cuenta, y no usa la IA. Solo cambia al cargar el catálogo: caché de una hora.
  @Get()
  @Public()
  @Header("Cache-Control", "public, max-age=3600")
  list(): Promise<FacetList> {
    return this.facets.list();
  }
}
