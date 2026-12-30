import {
  Controller,
  Delete,
  Get,
  Header,
  HttpCode,
  HttpStatus,
  Param,
  Post,
  Query,
} from "@nestjs/common";
import { ApiBearerAuth, ApiTags } from "@nestjs/swagger";
import {
  type AdminSheetRequestList,
  type AdminSheetRequestsQuery,
  AdminSheetRequestsQuerySchema,
  type CodeParam,
  CodeParamSchema,
  type IdParam,
  IdParamSchema,
  type LocaleQuery,
  LocaleQuerySchema,
  type NoticeList,
  type SheetRequestState,
} from "@music/schemas";
import { type AuthContext, CurrentUser, RequireRole } from "../auth/auth.decorators.js";
import { NoticesService } from "./notices.service.js";
import { SheetRequestsService } from "./sheet-requests.service.js";

/** Pedir la ficha de una obra (F-03). Exige sesión: un visitante no puede pedir nada. */
@ApiTags("sheets")
@ApiBearerAuth()
@Controller("works")
export class WorkSheetController {
  constructor(private readonly requests: SheetRequestsService) {}

  @Get(":code/sheet-request")
  @Header("Cache-Control", "no-store")
  state(
    @CurrentUser() auth: AuthContext,
    @Param({ schema: CodeParamSchema }) { code }: CodeParam,
  ): Promise<SheetRequestState> {
    return this.requests.state(auth, code);
  }

  @Post(":code/sheet")
  @HttpCode(HttpStatus.OK)
  @Header("Cache-Control", "no-store")
  request(
    @CurrentUser() auth: AuthContext,
    @Param({ schema: CodeParamSchema }) { code }: CodeParam,
  ): Promise<SheetRequestState> {
    return this.requests.request(auth, code);
  }
}

/** Los avisos de la persona de la sesión, nunca los de un id que llegue en la petición. */
@ApiTags("users")
@ApiBearerAuth()
@Controller("users/me/notices")
export class NoticesController {
  constructor(private readonly notices: NoticesService) {}

  @Get()
  @Header("Cache-Control", "no-store")
  list(
    @CurrentUser() { userId }: AuthContext,
    @Query({ schema: LocaleQuerySchema }) { locale }: LocaleQuery,
  ): Promise<NoticeList> {
    return this.notices.unread(userId, locale);
  }

  @Post(":id/read")
  @HttpCode(HttpStatus.NO_CONTENT)
  markRead(
    @CurrentUser() { userId }: AuthContext,
    @Param({ schema: IdParamSchema }) { id }: IdParam,
  ): Promise<void> {
    return this.notices.markRead(userId, id);
  }
}

/** Las peticiones en el panel del SuperAdmin (F-22): cuántas personas, nunca quiénes. */
@ApiTags("admin")
@ApiBearerAuth()
@Controller("admin/sheet-requests")
@RequireRole("SUPERADMIN")
export class AdminSheetRequestsController {
  constructor(private readonly requests: SheetRequestsService) {}

  @Get()
  @Header("Cache-Control", "no-store")
  list(
    @Query({ schema: AdminSheetRequestsQuerySchema }) { page, locale }: AdminSheetRequestsQuery,
  ): Promise<AdminSheetRequestList> {
    return this.requests.adminList(page, locale);
  }

  @Post(":id/retry")
  @HttpCode(HttpStatus.NO_CONTENT)
  retry(@Param({ schema: IdParamSchema }) { id }: IdParam): Promise<void> {
    return this.requests.retry(id);
  }

  @Delete(":id")
  @HttpCode(HttpStatus.NO_CONTENT)
  discard(@Param({ schema: IdParamSchema }) { id }: IdParam): Promise<void> {
    return this.requests.discard(id);
  }
}
