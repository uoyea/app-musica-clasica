import { type ExecutionContext, Injectable } from "@nestjs/common";
import { ThrottlerGuard } from "@nestjs/throttler";

/** El límite de los errores del navegador es por IP y aparte del de /api/auth. */
@Injectable()
export class ClientLogThrottlerGuard extends ThrottlerGuard {
  protected override generateKey(_context: ExecutionContext, ip: string): string {
    return `client-log-${ip}`;
  }
}
