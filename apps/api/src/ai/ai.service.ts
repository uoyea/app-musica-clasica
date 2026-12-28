import { Inject, Injectable, Logger } from "@nestjs/common";
import {
  type LlmPriority,
  type LlmRequest,
  LlmRouter,
  type LlmRouterConfig,
  type RoutedResult,
} from "@music/ai";
import { AiUsageService } from "./ai-usage.service.js";

export const AI_ROUTER_CONFIG = Symbol("AI_ROUTER_CONFIG");

/**
 * La puerta de las funcionalidades a la IA (specs/proveedores-ia.md). Nunca recibe datos de quien
 * hace la petición: no se pueden enviar a los proveedores. Lanza `LlmQuotaError` (a la cola),
 * `LlmUnavailableError` o `LlmInvalidResponseError`.
 */
@Injectable()
export class AiService {
  readonly #router: LlmRouter;

  constructor(@Inject(AI_ROUTER_CONFIG) config: LlmRouterConfig, usage: AiUsageService) {
    const logger = new Logger(AiService.name);
    this.#router = new LlmRouter({
      ...config,
      store: usage,
      logger: {
        warn: (message) => logger.warn(message),
        error: (message) => logger.error(message),
      },
    });
  }

  generate<T>(
    request: LlmRequest<T>,
    options: { priority: LlmPriority },
  ): Promise<RoutedResult<T>> {
    return this.#router.generate(request, options);
  }
}
