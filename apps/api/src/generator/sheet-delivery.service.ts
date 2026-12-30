import { Injectable, Logger } from "@nestjs/common";
import type {
  AiFactValue,
  SheetSection,
  SheetResult,
  SheetResultResponse,
  VerifiedFact,
  VerifiedMovement,
} from "@music/schemas";
import type { Prisma } from "../generated/prisma/client.js";
import { PrismaService } from "../prisma/prisma.service.js";
import { validationError } from "../common/app-exception.js";
import { itemDepth, reservationExpired } from "./generator.service.js";
import {
  type CheckFragment,
  type CheckedSheet,
  type SheetSections,
  checkSheet,
  citedFragments,
  numbersIn,
} from "./sheet-checks.js";
import { WorkFactsService } from "./work-facts.service.js";

type Tx = Prisma.TransactionClient;
type Done = Extract<SheetResult, { outcome: "DONE" }>;

/** Cada sección de la ficha y dónde llega en la entrega. */
const SECTIONS = [
  ["ABOUT", "about"],
  ["FORM_OVERVIEW", "overview"],
  ["FORM_ANALYSIS", "analysis"],
] as const satisfies readonly (readonly [SheetSection, keyof SheetSections])[];

/** El motivo que queda en el panel cuando no pasa ninguna afirmación. Es un código, no un texto. */
export const NO_VALID_CLAIMS = "NO_VALID_CLAIMS";

/**
 * La entrega de una ficha (F-22): el servidor la comprueba sin IA, quita lo que no pasa y la
 * publica al momento como «sin revisar» (RN-20). Avisa a quienes la pidieron.
 */
@Injectable()
export class SheetDeliveryService {
  readonly #logger = new Logger(SheetDeliveryService.name);

  constructor(
    private readonly prisma: PrismaService,
    private readonly facts: WorkFactsService,
  ) {}

  async deliver(
    reservationId: string,
    result: SheetResult,
    now = new Date(),
  ): Promise<SheetResultResponse> {
    return this.prisma.$transaction(
      async (tx) => {
        // Bloquea el trabajo: dos entregas a la vez de la misma reserva no se pisan.
        const [item] = await tx.$queryRaw<
          {
            id: string;
            status: string;
            reserved_until: Date | null;
            subject_id: string;
          }[]
        >`
          SELECT id, status::text AS status, reserved_until, subject_id
          FROM generation_items
          WHERE reservation_id = ${reservationId}::uuid
          FOR UPDATE`;
        if (item === undefined) throw reservationExpired();
        if (item.status === "DONE" || item.status === "FAILED") {
          return this.#repeated(tx, item.subject_id, item.status);
        }
        if (
          item.status !== "RESERVED" ||
          item.reserved_until === null ||
          item.reserved_until <= now
        ) {
          throw reservationExpired();
        }

        // Una ficha normal no lleva «Forma y análisis» (specs/analisis-completo.md): si llega, el
        // generador tiene un fallo, y no se guarda nada.
        const depth = itemDepth();
        if (result.outcome === "DONE" && depth === "STANDARD") {
          if (result.es.analysis !== null || (result.ca?.analysis ?? null) !== null) {
            throw validationError();
          }
        }
        if (result.outcome === "FAILED") {
          await this.#fail(tx, item.id, result.reason, now);
          return { ...EMPTY, status: "FAILED" };
        }
        return this.#publish(tx, item.id, item.subject_id, result, now);
      },
      { timeout: 30_000 },
    );
  }

  async #publish(
    tx: Tx,
    itemId: string,
    workId: string,
    result: Done,
    now: Date,
  ): Promise<SheetResultResponse> {
    const work = await tx.work.findUniqueOrThrow({
      where: { id: workId },
      include: { composer: true },
    });
    const verified = await this.facts.verified(workId);
    const checked = checkSheet(result.es, result.ca, {
      fragments: await this.#fragments(tx, result, workId, work.composerId),
      verifiedNumbers: new Set(
        [
          work.title,
          work.subtitle,
          work.titleEs,
          work.titleCa,
          work.composer.name,
          work.composer.birthYear,
          work.composer.deathYear,
          ...verified.facts.flatMap(factTexts),
          ...verified.movements.flatMap(movementTexts),
        ].flatMap((text) => (text === null ? [] : numbersIn(String(text)))),
      ),
      verifiedKinds: verified.verifiedKinds,
      // Repetir el título de la obra o el de un movimiento no es copiar (fichas extensas).
      titles: [
        work.title,
        work.subtitle,
        work.titleEs,
        work.titleCa,
        ...verified.movements.flatMap((movement) => Object.values(movement.title)),
      ].flatMap((title) => (title ? [title] : [])),
    });

    const counts = {
      discardedClaims: checked.discardedClaims,
      discardedFacts: checked.discardedFacts,
    };
    if (checked.about === null && checked.overview === null && checked.analysis === null) {
      await this.#fail(tx, itemId, NO_VALID_CLAIMS, now);
      return { ...EMPTY, ...counts, status: "FAILED" };
    }

    const models = result.models;
    for (const [section, key] of SECTIONS) {
      const content = checked[key];
      if (content === null) continue;
      const translated = checked.translation?.[key] ?? null;
      const cited = citedFragments({ [key]: content });
      await this.#saveSection(tx, workId, section, content, translated, cited, result);
    }
    await this.#saveAiFacts(tx, workId, checked);

    await tx.generationItem.update({
      where: { id: itemId },
      data: { status: "DONE", finishedAt: now, reservedUntil: null, failureReason: null },
    });
    const requests = await tx.sheetRequest.findMany({
      where: { itemId },
      select: { userId: true },
    });
    await tx.notice.createMany({
      data: requests.map(({ userId }) => ({ userId, type: "SHEET_READY" as const, workId })),
    });
    this.#logger.log(
      {
        event: "SHEET_PUBLISHED",
        itemId,
        ...counts,
        writer: models.writer,
        reviewer: models.reviewer,
      },
      "Ficha publicada",
    );
    return {
      status: "PUBLISHED",
      alreadyDelivered: false,
      ...counts,
      translationKept: checked.translation !== null,
    };
  }

  /** Los fragmentos citados que existen y son de la obra o de su compositor. */
  async #fragments(tx: Tx, result: Done, workId: string, composerId: string) {
    const ids = [
      ...citedFragments(result.es),
      ...(result.ca ? citedFragments(result.ca) : []),
      ...result.es.facts.map((fact) => fact.fragmentId),
    ];
    const unique = [...new Set(ids)];
    const rows =
      unique.length === 0
        ? []
        : await tx.$queryRaw<{ id: string; text: string; type: CheckFragment["type"] }[]>`
            SELECT f.id, f.text, d.type::text AS type
            FROM source_fragments f
            JOIN source_documents d ON d.id = f.document_id
            WHERE f.id = ANY(${unique}::uuid[])
              AND (d.work_id = ${workId}::uuid OR d.composer_id = ${composerId}::uuid)`;
    return new Map(rows.map((row) => [row.id, { text: row.text, type: row.type }]));
  }

  /**
   * Guarda una sección y sus fragmentos. Si ya existía (al regenerar), la sustituye y vuelve a
   * «sin revisar». La traducción que no se puede guardar se borra: ya no corresponde al castellano.
   */
  async #saveSection(
    tx: Tx,
    workId: string,
    section: SheetSection,
    content: NonNullable<SheetSections[keyof SheetSections]>,
    translated: SheetSections[keyof SheetSections],
    cited: Set<string>,
    result: Done,
  ) {
    const data = {
      content,
      status: "UNREVIEWED" as const,
      models: result.models,
      promptVersion: result.promptVersion,
      reviewedById: null,
      reviewedAt: null,
    };
    const saved = await tx.generatedContent.upsert({
      where: { subjectType_subjectId_section: { subjectType: "WORK", subjectId: workId, section } },
      create: { subjectType: "WORK", subjectId: workId, section, ...data },
      update: data,
      select: { id: true },
    });
    await tx.contentFragment.deleteMany({ where: { contentId: saved.id } });
    await tx.contentFragment.createMany({
      data: [...cited].map((fragmentId) => ({ contentId: saved.id, fragmentId })),
    });
    if (translated === null) {
      await tx.translation.deleteMany({ where: { contentId: saved.id, locale: "ca" } });
      return;
    }
    const translation = { content: translated, isStale: false, model: result.models.translator };
    await tx.translation.upsert({
      where: { contentId_locale: { contentId: saved.id, locale: "ca" } },
      create: { contentId: saved.id, locale: "ca", ...translation },
      update: translation,
    });
  }

  /** Los datos que la IA leyó en Wikipedia, solo de las clases que no tienen fuente verificada. */
  async #saveAiFacts(tx: Tx, workId: string, checked: CheckedSheet) {
    for (const [index, fact] of checked.facts.entries()) {
      const ca = checked.translation?.facts[index]?.value;
      const value: AiFactValue = {
        text: { es: fact.value, ...(ca === undefined ? {} : { ca }) },
        quote: fact.quote,
      };
      const data = {
        value,
        source: "WIKIPEDIA_AI" as const,
        sourceUrl: null,
        fragmentId: fact.fragmentId,
        confirmedById: null,
        confirmedAt: null,
      };
      await tx.workFact.upsert({
        where: { workId_kind: { workId, kind: fact.kind } },
        create: { workId, kind: fact.kind, ...data },
        update: data,
      });
    }
  }

  async #fail(tx: Tx, itemId: string, reason: string, now: Date) {
    await tx.generationItem.update({
      where: { id: itemId },
      data: { status: "FAILED", failureReason: reason, finishedAt: now, reservedUntil: null },
    });
    this.#logger.warn({ event: "SHEET_FAILED", itemId }, "La ficha no se ha podido generar");
  }

  async #repeated(tx: Tx, workId: string, status: string): Promise<SheetResultResponse> {
    if (status === "FAILED") return { ...EMPTY, alreadyDelivered: true, status: "FAILED" };
    const translations = await tx.translation.count({
      where: { locale: "ca", original: { subjectType: "WORK", subjectId: workId } },
    });
    return {
      ...EMPTY,
      alreadyDelivered: true,
      status: "PUBLISHED",
      translationKept: translations > 0,
    };
  }
}

const EMPTY = {
  alreadyDelivered: false,
  discardedClaims: 0,
  discardedFacts: 0,
  translationKept: false,
};

function factTexts({ value }: VerifiedFact): (string | number | null)[] {
  switch (value.kind) {
    case "YEAR":
      return [value.from, value.to];
    case "PREMIERE_DATE":
      return [value.date];
    case "PREMIERE_PLACE":
    case "KEY":
      return Object.values(value.item.labels);
    case "INSTRUMENTS":
      return value.items.flatMap((item) => Object.values(item.labels));
    case "DURATION":
      return [value.minutes];
  }
}

const movementTexts = (movement: VerifiedMovement) => [
  movement.position,
  ...Object.values(movement.title),
];
