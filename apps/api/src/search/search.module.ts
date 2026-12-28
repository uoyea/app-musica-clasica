import { Module } from "@nestjs/common";
import { SearchController } from "./search.controller.js";
import { SearchService } from "./search.service.js";

/** La búsqueda en el catálogo (F-02, parte 1). */
@Module({ controllers: [SearchController], providers: [SearchService] })
export class SearchModule {}
