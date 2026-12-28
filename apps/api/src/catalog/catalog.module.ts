import { Module } from "@nestjs/common";
import { CatalogImportService } from "./catalog-import.service.js";

/** El catálogo de compositores y obras (specs/precarga-catalogo.md). Sin endpoints todavía. */
@Module({ providers: [CatalogImportService], exports: [CatalogImportService] })
export class CatalogModule {}
