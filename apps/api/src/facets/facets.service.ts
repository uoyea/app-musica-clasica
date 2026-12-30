import { Injectable } from "@nestjs/common";
import { EPOCHS, FORMS, type FacetList, GENRES, SCORINGS } from "@music/schemas";
import { PrismaService } from "../prisma/prisma.service.js";

interface CountRow {
  value: string;
  count: bigint;
}

/** Los valores conocidos, en el orden de @music/schemas, con su número de obras; sin los vacíos. */
function inOrder<T extends string>(known: readonly T[], rows: readonly CountRow[]) {
  const counts = new Map(rows.map((row) => [row.value, Number(row.count)]));
  return known.flatMap((value) => {
    const count = counts.get(value) ?? 0;
    return count > 0 ? [{ value, count }] : [];
  });
}

/** Los valores de cada faceta con cuántas obras los tienen (specs/facetas.md, «API»). */
@Injectable()
export class FacetsService {
  constructor(private readonly prisma: PrismaService) {}

  async list(): Promise<FacetList> {
    const [scoring, form, epoch, genre] = await Promise.all([
      this.prisma.$queryRaw<CountRow[]>`
        SELECT value, count(*) AS count FROM work_facets WHERE kind = 'SCORING' GROUP BY value`,
      this.prisma.$queryRaw<CountRow[]>`
        SELECT value, count(*) AS count FROM work_facets WHERE kind = 'FORM' GROUP BY value`,
      this.prisma.$queryRaw<CountRow[]>`
        SELECT c.epoch::text AS value, count(*) AS count FROM works w
        JOIN composers c ON c.id = w.composer_id WHERE c.epoch IS NOT NULL GROUP BY c.epoch`,
      this.prisma.$queryRaw<CountRow[]>`
        SELECT genre::text AS value, count(*) AS count FROM works WHERE genre IS NOT NULL GROUP BY genre`,
    ]);
    return {
      scoring: inOrder(SCORINGS, scoring),
      form: inOrder(FORMS, form),
      epoch: inOrder(EPOCHS, epoch),
      genre: inOrder(GENRES, genre),
    };
  }
}
