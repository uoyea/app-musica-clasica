import { HttpStatus, Injectable, Logger } from "@nestjs/common";
import {
  type ContextFragment,
  type EvaluationContext,
  type GeneratorContext,
  RESERVATION_MINUTES,
  type Renewed,
  type SheetDepth,
  type ReservationList,
} from "@music/schemas";
import { AppException } from "../common/app-exception.js";
import type { Composer, Genre, Work } from "../generated/prisma/client.js";
import { PrismaService } from "../prisma/prisma.service.js";
import {
  type FoundFragment,
  SourcesService,
  SourcesUnavailableError,
} from "../sources/sources.service.js";
import { WorkFactsService } from "./work-facts.service.js";

const RESERVATION_MS = RESERVATION_MINUTES * 60 * 1000;

/**
 * El nivel de la ficha que se genera. Las peticiones de los usuarios son siempre de ficha normal
 * (F-22). El análisis completo llegará con los lotes, que guardan su nivel; hasta entonces, todo
 * trabajo es de ficha normal.
 */
export function itemDepth(): SheetDepth {
  return "STANDARD";
}

export const reservationExpired = () =>
  new AppException("RESERVATION_EXPIRED", HttpStatus.CONFLICT);

const sourcesUnavailable = () =>
  new AppException("SOURCES_UNAVAILABLE", HttpStatus.SERVICE_UNAVAILABLE);

type WorkWithComposer = Work & { composer: Composer };

/**
 * Los temas con que se buscan los fragmentos: los tres apartados de «La obra» y «Cómo es»
 * (specs/rag.md y specs/fichas-extensas.md).
 */
export const topics = (title: string, composer: string) => ({
  origin: `${title}, de ${composer}: origen, encargo, contexto y composición de la obra`,
  premiere: `${title}, de ${composer}: estreno, primeras interpretaciones, recepción, revisiones y publicación`,
  legacy: `${title}, de ${composer}: legado, influencia, lugar en el repertorio e importancia actual`,
  form: `${title}, de ${composer}: forma, estructura, movimientos, instrumentación y carácter`,
});

/**
 * Las reservas del generador local (F-22). Cada reserva dura 10 minutos si no se renueva; una
 * caducada vuelve a la cola sin contar como fallida. El orden de la cola: lo que un Admin pide
 * regenerar, después las peticiones (más personas primero y, a igualdad, la más antigua) y al
 * final los lotes.
 */
@Injectable()
export class GeneratorService {
  readonly #logger = new Logger(GeneratorService.name);

  constructor(
    private readonly prisma: PrismaService,
    private readonly sources: SourcesService,
    private readonly facts: WorkFactsService,
  ) {}

  /**
   * Reserva hasta `max` obras. `SKIP LOCKED` hace que dos generadores a la vez no se lleven la
   * misma. Cada reserva recibe un id nuevo, así que la de una obra que caducó y se volvió a
   * reservar ya no vale.
   */
  async reserve(max: number, now = new Date()): Promise<ReservationList> {
    const until = new Date(now.getTime() + RESERVATION_MS);
    const rows = await this.prisma.$queryRaw<
      {
        reservation_id: string;
        short_code: string;
        reserved_until: Date;
        priority: number;
        people: bigint;
        created_at: Date;
        id: string;
      }[]
    >`
      WITH candidates AS (
        SELECT g.id, w.short_code, g.created_at,
               CASE g.origin WHEN 'REGENERATION' THEN 0 WHEN 'REQUEST' THEN 1 ELSE 2 END AS priority,
               (SELECT count(*) FROM sheet_requests r WHERE r.item_id = g.id) AS people
        FROM generation_items g
        JOIN works w ON w.id = g.subject_id
        WHERE g.subject_type = 'WORK'
          AND (g.status = 'PENDING' OR (g.status = 'RESERVED' AND g.reserved_until <= ${now}))
        ORDER BY priority, people DESC, g.created_at, g.id
        LIMIT ${max}
        FOR UPDATE OF g SKIP LOCKED
      )
      UPDATE generation_items g
      SET status = 'RESERVED', reservation_id = uuidv7(), reserved_until = ${until}
      FROM candidates c
      WHERE g.id = c.id
      RETURNING g.reservation_id, c.short_code, g.reserved_until, c.priority, c.people,
                c.created_at, c.id`;
    // RETURNING no conserva el orden: se ordena otra vez con las mismas claves.
    rows.sort(
      (a, b) =>
        a.priority - b.priority ||
        Number(b.people - a.people) ||
        a.created_at.getTime() - b.created_at.getTime() ||
        a.id.localeCompare(b.id),
    );
    if (rows.length > 0) {
      this.#logger.log({ event: "GENERATOR_RESERVED", count: rows.length }, "Obras reservadas");
    }
    return {
      items: rows.map((row) => ({
        id: row.reservation_id,
        subject: { type: "WORK", code: row.short_code },
        reservedUntil: row.reserved_until.toISOString(),
      })),
    };
  }

  async renew(reservationId: string, now = new Date()): Promise<Renewed> {
    const until = new Date(now.getTime() + RESERVATION_MS);
    const { count } = await this.prisma.generationItem.updateMany({
      where: { reservationId, status: "RESERVED", reservedUntil: { gt: now } },
      data: { reservedUntil: until },
    });
    if (count === 0) throw reservationExpired();
    return { reservedUntil: until.toISOString() };
  }

  /** Devuelve la obra a la cola. Si la reserva ya caducó o se entregó, no cambia nada. */
  async release(reservationId: string, now = new Date()): Promise<void> {
    await this.prisma.generationItem.updateMany({
      where: { reservationId, status: "RESERVED", reservedUntil: { gt: now } },
      data: { status: "PENDING", reservationId: null, reservedUntil: null },
    });
  }

  /**
   * Lo que necesita el generador para redactar la ficha: los datos de la obra, sus datos básicos
   * verificados y los fragmentos de cada sección. La primera vez busca las fuentes y los datos
   * básicos. Si no responden, la obra vuelve a la cola y se responde SOURCES_UNAVAILABLE.
   */
  async context(reservationId: string, now = new Date()): Promise<GeneratorContext> {
    const item = await this.activeItem(reservationId, now);
    const work = await this.prisma.work.findUniqueOrThrow({
      where: { id: item.subjectId },
      include: { composer: true },
    });
    try {
      return { reservationId, ...(await this.#workContext(work)) };
    } catch (error) {
      if (!(error instanceof SourcesUnavailableError)) throw error;
      await this.release(reservationId, now);
      throw sourcesUnavailable();
    }
  }

  /**
   * El contexto para evaluar los modelos (F-22): el mismo que el de una reserva, de ficha normal,
   * pero sin reservar la obra ni tocar la cola. Como una reserva, la primera vez prepara las fuentes
   * y los datos básicos.
   */
  async evaluationContext(wikidataId: string): Promise<EvaluationContext> {
    const work = await this.prisma.work.findUnique({
      where: { wikidataId },
      include: { composer: true },
    });
    if (work === null) throw new AppException("WORK_NOT_FOUND", HttpStatus.NOT_FOUND);
    try {
      return await this.#workContext(work);
    } catch (error) {
      if (!(error instanceof SourcesUnavailableError)) throw error;
      throw sourcesUnavailable();
    }
  }

  async #workContext(work: WorkWithComposer): Promise<EvaluationContext> {
    const topic = topics(work.title, work.composer.name);
    const sourcesStatus = await this.sources.ensureSources(work.id);
    await this.facts.ensure(work.id);
    const find = (text: string) =>
      this.sources
        .findFragments(work.id, text, { target: "LOCAL" })
        .then((found) => found.map(toContext));
    const [verified, origin, premiere, legacy, form] = await Promise.all([
      this.facts.verified(work.id),
      find(topic.origin),
      find(topic.premiere),
      find(topic.legacy),
      find(topic.form),
    ]);
    return {
      depth: itemDepth(),
      work: {
        code: work.shortCode,
        title: work.title,
        titleEs: work.titleEs,
        titleCa: work.titleCa,
        genre: work.genre as Genre | null,
        composer: {
          name: work.composer.name,
          birthYear: work.composer.birthYear,
          deathYear: work.composer.deathYear,
        },
      },
      facts: verified.facts,
      movements: verified.movements,
      sourcesStatus,
      fragments: { origin, premiere, legacy, form },
    };
  }

  /** La reserva sin caducar, o RESERVATION_EXPIRED. */
  async activeItem(reservationId: string, now = new Date()) {
    const item = await this.prisma.generationItem.findFirst({
      where: { reservationId, status: "RESERVED", reservedUntil: { gt: now } },
      select: { id: true, subjectId: true },
    });
    if (item === null) throw reservationExpired();
    return item;
  }
}

function toContext(fragment: FoundFragment): ContextFragment {
  return {
    id: fragment.id,
    type: fragment.type,
    owner: fragment.owner,
    language: fragment.source.language,
    section: fragment.section,
    text: fragment.text,
    source: {
      title: fragment.source.title,
      url: fragment.source.url,
      license: fragment.source.license,
      author: fragment.source.author,
      year: fragment.source.year,
    },
  };
}
