import { Controller, Get, Header, Query, UseGuards } from "@nestjs/common";
import { ApiTags } from "@nestjs/swagger";
import { Throttle } from "@nestjs/throttler";
import {
  SEARCH_RATE_LIMIT,
  type SearchQuery,
  SearchQuerySchema,
  type SearchResult,
} from "@music/schemas";
import { Public } from "../auth/auth.decorators.js";
import { SearchThrottlerGuard } from "./search-throttler.guard.js";
import { SearchService } from "./search.service.js";

@ApiTags("search")
@Controller("search")
export class SearchController {
  constructor(private readonly search: SearchService) {}

  // Público: el catálogo se consulta sin cuenta y la búsqueda no usa la IA ni gasta cuota (F-02).
  // Por eso admite 60 por minuto e IP. El texto buscado no se registra: los logs quitan los
  // parámetros de la dirección.
  @Get()
  @Public()
  @UseGuards(SearchThrottlerGuard)
  @Throttle({ default: { limit: SEARCH_RATE_LIMIT.limit, ttl: SEARCH_RATE_LIMIT.ttlMs } })
  @Header("Cache-Control", "no-store")
  find(@Query({ schema: SearchQuerySchema }) query: SearchQuery): Promise<SearchResult> {
    return this.search.search(query);
  }
}
