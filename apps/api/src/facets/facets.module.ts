import { Module } from "@nestjs/common";
import { FacetsController } from "./facets.controller.js";
import { FacetsService } from "./facets.service.js";

/** Las facetas del catálogo (specs/facetas.md). La búsqueda las aplica en SearchService. */
@Module({ controllers: [FacetsController], providers: [FacetsService] })
export class FacetsModule {}
