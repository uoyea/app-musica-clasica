import {
  Body,
  Controller,
  Delete,
  Get,
  Header,
  HttpCode,
  HttpStatus,
  Patch,
  Post,
  Res,
} from "@nestjs/common";
import { ApiBearerAuth, ApiTags } from "@nestjs/swagger";
import {
  type AccountExport,
  type DeleteAccount,
  DeleteAccountSchema,
  type Me,
  type Onboarding,
  OnboardingSchema,
  type UpdateMe,
  UpdateMeSchema,
} from "@music/schemas";
import type { Response } from "../common/http.js";
import { AllowPendingOnboarding, type AuthContext, CurrentUser } from "../auth/auth.decorators.js";
import { SessionCookies } from "../auth/cookies.js";
import { UsersService } from "./users.service.js";

@ApiTags("users")
@ApiBearerAuth()
@Controller("users/me")
export class UsersController {
  constructor(
    private readonly users: UsersService,
    private readonly cookies: SessionCookies,
  ) {}

  @Get()
  @AllowPendingOnboarding()
  @Header("Cache-Control", "no-store")
  getMe(@CurrentUser() { userId }: AuthContext): Promise<Me> {
    return this.users.getMe(userId);
  }

  @Post("onboarding")
  @HttpCode(HttpStatus.OK)
  @AllowPendingOnboarding()
  completeOnboarding(
    @CurrentUser() { userId }: AuthContext,
    @Body({ schema: OnboardingSchema }) body: Onboarding,
  ): Promise<Me> {
    return this.users.completeOnboarding(userId, body);
  }

  @Patch()
  updateMe(
    @CurrentUser() { userId }: AuthContext,
    @Body({ schema: UpdateMeSchema }) body: UpdateMe,
  ): Promise<Me> {
    return this.users.updateMe(userId, body);
  }

  @Get("export")
  @AllowPendingOnboarding()
  @Header("Cache-Control", "no-store")
  @Header("Content-Disposition", 'attachment; filename="account-data.json"')
  exportData(@CurrentUser() { userId }: AuthContext): Promise<AccountExport> {
    return this.users.exportData(userId);
  }

  @Delete()
  @HttpCode(HttpStatus.NO_CONTENT)
  @AllowPendingOnboarding()
  async deleteAccount(
    @CurrentUser() { userId }: AuthContext,
    @Body({ schema: DeleteAccountSchema }) { email }: DeleteAccount,
    @Res({ passthrough: true }) response: Response,
  ): Promise<void> {
    await this.users.deleteAccount(userId, email);
    this.cookies.clear(response);
  }
}
