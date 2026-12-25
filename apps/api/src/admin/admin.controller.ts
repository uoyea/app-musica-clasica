import { Body, Controller, Get, Header, Param, Put, Query } from "@nestjs/common";
import { ApiBearerAuth, ApiTags } from "@nestjs/swagger";
import {
  type AdminStats,
  type AdminUser,
  type AdminUserList,
  type AdminUsersQuery,
  AdminUsersQuerySchema,
  type IdParam,
  IdParamSchema,
  type RoleChangeList,
  type RoleChangesQuery,
  RoleChangesQuerySchema,
  type UpdateUserRole,
  UpdateUserRoleSchema,
} from "@music/schemas";
import { type AuthContext, CurrentUser, RequireRole } from "../auth/auth.decorators.js";
import { AdminService } from "./admin.service.js";

/** Panel del SuperAdmin (F-18). Un Admin no entra. */
@ApiTags("admin")
@ApiBearerAuth()
@Controller("admin")
@RequireRole("SUPERADMIN")
export class AdminController {
  constructor(private readonly admin: AdminService) {}

  @Get("stats")
  @Header("Cache-Control", "no-store")
  stats(): Promise<AdminStats> {
    return this.admin.stats();
  }

  @Get("users")
  @Header("Cache-Control", "no-store")
  listUsers(
    @Query({ schema: AdminUsersQuerySchema }) query: AdminUsersQuery,
  ): Promise<AdminUserList> {
    return this.admin.listUsers(query);
  }

  /** Quién lo cambia sale de la sesión, nunca de la petición. */
  @Put("users/:id/role")
  updateRole(
    @CurrentUser() { userId }: AuthContext,
    @Param({ schema: IdParamSchema }) { id }: IdParam,
    @Body({ schema: UpdateUserRoleSchema }) { role }: UpdateUserRole,
  ): Promise<AdminUser> {
    return this.admin.updateRole(userId, id, role);
  }

  @Get("role-changes")
  @Header("Cache-Control", "no-store")
  roleChanges(
    @Query({ schema: RoleChangesQuerySchema }) query: RoleChangesQuery,
  ): Promise<RoleChangeList> {
    return this.admin.roleChanges(query);
  }
}
