import {
  ErrorResponseSchema,
  type EvaluationContext,
  EvaluationContextSchema,
  type GeneratorContext,
  GeneratorContextSchema,
  type Reservation,
  ReservationListSchema,
  WikidataIdSchema,
  type SheetResult,
  type SheetResultResponse,
  SheetResultResponseSchema,
} from "@music/schemas";

/** Lo que espera cada petición a la API. La entrega puede tardar: comprueba toda la ficha. */
const TIMEOUT_MS = 60_000;

/** La reserva caducó o ya no es de esta obra: no se sigue con ella. */
export class ReservationExpiredError extends Error {
  override readonly name = "ReservationExpiredError";
}

/** La API no responde o responde con un fallo suyo: se vuelve a intentar más tarde. */
export class ApiUnavailableError extends Error {
  override readonly name = "ApiUnavailableError";
}

/** Un error que no se arregla esperando (token revocado, petición rechazada): se para. */
export class ApiRejectedError extends Error {
  override readonly name = "ApiRejectedError";
  constructor(
    readonly status: number,
    readonly code: string,
  ) {
    super(`La API rechazó la petición: ${code} (HTTP ${status})`);
  }
}

/** Lo que usa el programa de la API: así los tests usan una versión falsa. */
export interface GeneratorApi {
  reserve(max: number): Promise<Reservation[]>;
  context(reservationId: string): Promise<GeneratorContext>;
  renew(reservationId: string): Promise<void>;
  deliver(reservationId: string, result: SheetResult): Promise<SheetResultResponse>;
  release(reservationId: string): Promise<void>;
}

/** Lo que usa la evaluación de los modelos: solo lee, nunca reserva ni entrega (F-22). */
export interface EvaluationApi {
  evaluationContext(wikidataId: string): Promise<EvaluationContext>;
}

export interface HttpGeneratorApiOptions {
  baseUrl: string;
  token: string;
  fetch?: typeof fetch;
}

/** La API del generador (F-22), con el token del `.env`. El token no sale nunca en un error. */
export class HttpGeneratorApi implements GeneratorApi, EvaluationApi {
  readonly #options: HttpGeneratorApiOptions;

  constructor(options: HttpGeneratorApiOptions) {
    this.#options = options;
  }

  async reserve(max: number): Promise<Reservation[]> {
    const body = await this.#send("POST", "/reservations", { max });
    return ReservationListSchema.parse(body).items;
  }

  async context(reservationId: string): Promise<GeneratorContext> {
    return GeneratorContextSchema.parse(
      await this.#send("GET", `/reservations/${reservationId}/context`),
    );
  }

  async renew(reservationId: string): Promise<void> {
    await this.#send("POST", `/reservations/${reservationId}/renew`);
  }

  async deliver(reservationId: string, result: SheetResult): Promise<SheetResultResponse> {
    const body = await this.#send("POST", `/reservations/${reservationId}/result`, result);
    return SheetResultResponseSchema.parse(body);
  }

  async release(reservationId: string): Promise<void> {
    await this.#send("DELETE", `/reservations/${reservationId}`);
  }

  async evaluationContext(wikidataId: string): Promise<EvaluationContext> {
    // Va en la ruta: solo se admite el formato de un id de Wikidata.
    if (!WikidataIdSchema.safeParse(wikidataId).success) {
      throw new Error("Id de Wikidata no válido");
    }
    return EvaluationContextSchema.parse(await this.#send("GET", `/works/${wikidataId}/context`));
  }

  async #send(method: string, path: string, body?: unknown): Promise<unknown> {
    // El id de la reserva viene de la propia API, pero va en la ruta: solo se admite su formato.
    if (!/^\/(reservations(\/[0-9a-f-]{36}(\/[a-z]+)?)?|works\/Q\d+\/context)$/.test(path)) {
      throw new Error("Id de reserva no válido");
    }
    let response: Response;
    try {
      response = await (this.#options.fetch ?? fetch)(
        `${this.#options.baseUrl}/api/generator${path}`,
        {
          method,
          headers: {
            authorization: `Bearer ${this.#options.token}`,
            ...(body === undefined ? {} : { "content-type": "application/json" }),
          },
          ...(body === undefined ? {} : { body: JSON.stringify(body) }),
          signal: AbortSignal.timeout(TIMEOUT_MS),
        },
      );
    } catch {
      // El error original lleva la petición, con su cabecera: no se propaga.
      throw new ApiUnavailableError("La API no responde");
    }
    if (response.status === 204) return undefined;
    const json: unknown = await response.json().catch(() => undefined);
    if (response.ok) return json;

    const code = ErrorResponseSchema.safeParse(json).data?.code ?? "UNKNOWN";
    if (code === "RESERVATION_EXPIRED") throw new ReservationExpiredError(code);
    if (response.status >= 500 || response.status === 429) {
      throw new ApiUnavailableError(`La API respondió ${code} (HTTP ${response.status})`);
    }
    throw new ApiRejectedError(response.status, code);
  }
}
