import {
  Body,
  Controller,
  Delete,
  Get,
  Header,
  HttpCode,
  HttpStatus,
  Param,
  Post,
  UseGuards,
} from "@nestjs/common";
import { ApiBearerAuth, ApiTags } from "@nestjs/swagger";
import {
  type CreatedGeneratorToken,
  type EvaluationContext,
  type GeneratorContext,
  type GeneratorTokenStatus,
  type Renewed,
  type ReservationList,
  type ReservationParam,
  ReservationParamSchema,
  type ReserveRequest,
  ReserveRequestSchema,
  type SheetResult,
  type SheetResultResponse,
  SheetResultSchema,
  type WikidataIdParam,
  WikidataIdParamSchema,
} from "@music/schemas";
import { type AuthContext, CurrentUser, Public, RequireRole } from "../auth/auth.decorators.js";
import { GeneratorTokenGuard } from "./generator-token.guard.js";
import { GeneratorTokenService } from "./generator-token.service.js";
import { GeneratorService } from "./generator.service.js";
import { SheetDeliveryService } from "./sheet-delivery.service.js";

/**
 * La API del generador local (F-22). `@Public()` solo quita la sesión de usuario: estos endpoints
 * exigen el token del generador, que comprueba `GeneratorTokenGuard`. Una sesión de usuario no
 * vale aquí, y el token no vale en el resto de la API.
 */
@ApiTags("generator")
@ApiBearerAuth()
@Controller("generator/reservations")
@Public()
@UseGuards(GeneratorTokenGuard)
export class GeneratorController {
  constructor(
    private readonly generator: GeneratorService,
    private readonly delivery: SheetDeliveryService,
  ) {}

  @Post()
  @HttpCode(HttpStatus.OK)
  @Header("Cache-Control", "no-store")
  reserve(
    @Body({ schema: ReserveRequestSchema }) { max }: ReserveRequest,
  ): Promise<ReservationList> {
    return this.generator.reserve(max);
  }

  @Get(":id/context")
  @Header("Cache-Control", "no-store")
  context(
    @Param({ schema: ReservationParamSchema }) { id }: ReservationParam,
  ): Promise<GeneratorContext> {
    return this.generator.context(id);
  }

  @Post(":id/renew")
  @HttpCode(HttpStatus.OK)
  @Header("Cache-Control", "no-store")
  renew(@Param({ schema: ReservationParamSchema }) { id }: ReservationParam): Promise<Renewed> {
    return this.generator.renew(id);
  }

  @Post(":id/result")
  @HttpCode(HttpStatus.OK)
  @Header("Cache-Control", "no-store")
  result(
    @Param({ schema: ReservationParamSchema }) { id }: ReservationParam,
    @Body({ schema: SheetResultSchema }) result: SheetResult,
  ): Promise<SheetResultResponse> {
    return this.delivery.deliver(id, result);
  }

  @Delete(":id")
  @HttpCode(HttpStatus.NO_CONTENT)
  release(@Param({ schema: ReservationParamSchema }) { id }: ReservationParam): Promise<void> {
    return this.generator.release(id);
  }
}

/**
 * Las obras para evaluar los modelos (F-22), por su id de Wikidata. Igual que las reservas,
 * `@Public()` solo quita la sesión de usuario: lo protege el token del generador.
 */
@ApiTags("generator")
@ApiBearerAuth()
@Controller("generator/works")
@Public()
@UseGuards(GeneratorTokenGuard)
export class GeneratorWorksController {
  constructor(private readonly generator: GeneratorService) {}

  @Get(":wikidataId/context")
  @Header("Cache-Control", "no-store")
  context(
    @Param({ schema: WikidataIdParamSchema }) { wikidataId }: WikidataIdParam,
  ): Promise<EvaluationContext> {
    return this.generator.evaluationContext(wikidataId);
  }
}

/** El token del generador en el panel del SuperAdmin (F-22). Se ve una sola vez, al crearlo. */
@ApiTags("admin")
@ApiBearerAuth()
@Controller("admin/generator-token")
@RequireRole("SUPERADMIN")
export class AdminGeneratorTokenController {
  constructor(private readonly tokens: GeneratorTokenService) {}

  @Get()
  @Header("Cache-Control", "no-store")
  status(): Promise<GeneratorTokenStatus> {
    return this.tokens.status();
  }

  @Post()
  @HttpCode(HttpStatus.CREATED)
  @Header("Cache-Control", "no-store")
  create(@CurrentUser() auth: AuthContext): Promise<CreatedGeneratorToken> {
    return this.tokens.create(auth.userId);
  }

  @Delete()
  @HttpCode(HttpStatus.NO_CONTENT)
  revoke(@CurrentUser() auth: AuthContext): Promise<void> {
    return this.tokens.revoke(auth.userId);
  }
}
