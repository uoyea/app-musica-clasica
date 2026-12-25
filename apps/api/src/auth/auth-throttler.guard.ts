import { type ExecutionContext, Injectable } from "@nestjs/common";
import { ThrottlerGuard } from "@nestjs/throttler";

/** El límite de /api/auth es por IP y suma todos sus endpoints, no cada uno por su lado. */
@Injectable()
export class AuthThrottlerGuard extends ThrottlerGuard {
  protected override generateKey(_context: ExecutionContext, ip: string): string {
    return `auth-${ip}`;
  }
}
