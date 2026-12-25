import {
  Body,
  Controller,
  Get,
  Header,
  HttpCode,
  HttpStatus,
  Param,
  Post,
  Query,
  UseGuards,
} from "@nestjs/common";
import { ApiBearerAuth, ApiTags } from "@nestjs/swagger";
import { Throttle } from "@nestjs/throttler";
import {
  CLIENT_LOG_RATE_LIMIT,
  type ClientLog,
  ClientLogSchema,
  type IdParam,
  IdParamSchema,
  type LogDetail,
  type LogList,
  type LogsQuery,
  LogsQuerySchema,
} from "@music/schemas";
import { Public, RequireRole } from "../auth/auth.decorators.js";
import { ClientLogThrottlerGuard } from "./client-log-throttler.guard.js";
import { LogsService } from "./logs.service.js";

@ApiTags("logs")
@Controller("logs")
export class ClientLogsController {
  constructor(private readonly logs: LogsService) {}

  // Público: también hay que recoger los errores de quien no ha entrado (F-18). Por eso admite
  // 10 por minuto e IP, limita cada campo y rechaza los desconocidos. Lo que llega puede ser falso:
  // se guarda como texto y el panel lo muestra como texto.
  @Post("client")
  @Public()
  @UseGuards(ClientLogThrottlerGuard)
  @Throttle({ default: { limit: CLIENT_LOG_RATE_LIMIT.limit, ttl: CLIENT_LOG_RATE_LIMIT.ttlMs } })
  @HttpCode(HttpStatus.NO_CONTENT)
  recordClientError(@Body({ schema: ClientLogSchema }) body: ClientLog): void {
    this.logs.recordClientError(body);
  }
}

@ApiTags("admin")
@ApiBearerAuth()
@Controller("admin/logs")
@RequireRole("SUPERADMIN")
export class AdminLogsController {
  constructor(private readonly logs: LogsService) {}

  @Get()
  @Header("Cache-Control", "no-store")
  list(@Query({ schema: LogsQuerySchema }) query: LogsQuery): Promise<LogList> {
    return this.logs.list(query);
  }

  @Get(":id")
  @Header("Cache-Control", "no-store")
  detail(@Param({ schema: IdParamSchema }) { id }: IdParam): Promise<LogDetail> {
    return this.logs.detail(id);
  }
}
