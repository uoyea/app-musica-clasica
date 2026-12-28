import { type ExecutionContext, Injectable } from "@nestjs/common";
import { ThrottlerGuard } from "@nestjs/throttler";

/** El límite de la búsqueda es por IP y aparte del de /api/auth y del de los logs (F-02). */
@Injectable()
export class SearchThrottlerGuard extends ThrottlerGuard {
  protected override generateKey(_context: ExecutionContext, ip: string): string {
    return `search-${ip}`;
  }
}
