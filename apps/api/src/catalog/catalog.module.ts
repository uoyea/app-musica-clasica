import { Module } from "@nestjs/common";
import { CatalogImportService } from "./catalog-import.service.js";
import { ComposersController, PortraitsController, WorksController } from "./catalog.controller.js";
import { CatalogService } from "./catalog.service.js";

/** El catálogo de compositores y obras (specs/precarga-catalogo.md y F-02). */
@Module({
  controllers: [WorksController, ComposersController, PortraitsController],
  providers: [CatalogImportService, CatalogService],
  exports: [CatalogImportService],
})
export class CatalogModule {}
