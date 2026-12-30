import { join } from "node:path";
import { HttpStatus, Injectable } from "@nestjs/common";
import {
  COMPOSER_WORKS_PAGE_SIZE,
  type ComposerDetail,
  type ComposerWorks,
  type ComposerWorksQuery,
  type Locale,
  WORK_GROUPS,
  type WorkDetail,
  type WorkGroup,
  composerSlug,
  workSlug,
} from "@music/schemas";
import { AppException } from "../common/app-exception.js";
import type { Genre } from "../generated/prisma/client.js";
import { PrismaService } from "../prisma/prisma.service.js";
import { composerName, toWorkSummary, workTitle } from "../search/search.service.js";
import { workSheetStatus, worksWithSheet } from "../sheets/sheet-status.js";
import { catalogPaths } from "./catalog-files.js";
import { loadWorkSheet } from "./work-sheet-view.js";
import { PORTRAITS_DIR } from "./copy-store.js";

/**
 * Lo que enseñan las páginas básicas de obra y compositor (F-02, parte 1): solo datos del
 * catálogo, que tienen fuente. F-03 y F-23 añaden el resto.
 */
@Injectable()
export class CatalogService {
  readonly #portraitsDir = join(catalogPaths().copy, PORTRAITS_DIR);

  constructor(private readonly prisma: PrismaService) {}

  async work(code: string, locale: Locale): Promise<WorkDetail> {
    const work = await this.prisma.work.findUnique({
      where: { shortCode: code },
      include: { composer: true },
    });
    if (work === null) throw new AppException("WORK_NOT_FOUND", HttpStatus.NOT_FOUND);
    const sheetStatus = await workSheetStatus(this.prisma, work.id);
    const summary = toWorkSummary(work, locale, sheetStatus === "READY");
    const { facts, movements, sources, sheet } = await loadWorkSheet(this.prisma, work, locale);
    return {
      code: summary.code,
      title: summary.title,
      originalTitle: summary.originalTitle,
      composer: summary.composer,
      genre: summary.genre,
      isFeatured: summary.isFeatured,
      hasSheet: summary.hasSheet,
      slugs: {
        es: workSlug(composerName(work.composer, "es"), workTitle(work, "es")),
        ca: workSlug(composerName(work.composer, "ca"), workTitle(work, "ca")),
      },
      subtitle: work.subtitle,
      sheetStatus,
      facts,
      movements,
      sources,
      sheet,
    };
  }

  async composer(code: string, locale: Locale): Promise<ComposerDetail> {
    const composer = await this.prisma.composer.findUnique({ where: { shortCode: code } });
    if (composer === null) throw new AppException("COMPOSER_NOT_FOUND", HttpStatus.NOT_FOUND);
    const counts = await this.prisma.work.groupBy({
      by: ["genre"],
      where: { composerId: composer.id },
      _count: { _all: true },
    });
    const countOf = new Map(counts.map((row) => [row.genre ?? "OTHER", row._count._all]));
    return {
      code: composer.shortCode,
      slugs: {
        es: composerSlug(composerName(composer, "es")),
        ca: composerSlug(composerName(composer, "ca")),
      },
      name: composerName(composer, locale),
      birthYear: composer.birthYear,
      deathYear: composer.deathYear,
      epoch: composer.epoch,
      // La carga deja vacío el retrato que falta aprobar: si está, se puede mostrar.
      portrait:
        composer.portraitFile === null ||
        composer.portraitLicense === null ||
        composer.portraitSourceUrl === null
          ? null
          : {
              file: composer.portraitFile,
              author: composer.portraitAuthor,
              license: composer.portraitLicense,
              licenseUrl: composer.portraitLicenseUrl,
              sourceUrl: composer.portraitSourceUrl,
            },
      groups: WORK_GROUPS.filter((group) => countOf.has(group)).map((group) => ({
        group,
        count: countOf.get(group)!,
      })),
    };
  }

  /** Sus obras de un género: primero las destacadas y después por título, de 20 en 20. */
  async composerWorks(code: string, query: ComposerWorksQuery): Promise<ComposerWorks> {
    const composer = await this.prisma.composer.findUnique({ where: { shortCode: code } });
    if (composer === null) throw new AppException("COMPOSER_NOT_FOUND", HttpStatus.NOT_FOUND);
    const titleField = query.locale === "es" ? "titleEs" : "titleCa";
    const works = await this.prisma.work.findMany({
      where: { composerId: composer.id, genre: genreOf(query.group) },
      orderBy: [{ isFeatured: "desc" }, { [titleField]: "asc" }, { id: "asc" }],
      skip: query.offset,
      take: COMPOSER_WORKS_PAGE_SIZE + 1,
    });
    const page = works.slice(0, COMPOSER_WORKS_PAGE_SIZE);
    const withSheet = await worksWithSheet(
      this.prisma,
      page.map((work) => work.id),
    );
    return {
      items: page.map((work) => {
        const summary = toWorkSummary({ ...work, composer }, query.locale, withSheet.has(work.id));
        return {
          code: summary.code,
          slug: summary.slug,
          title: summary.title,
          originalTitle: summary.originalTitle,
          genre: summary.genre,
          isFeatured: summary.isFeatured,
          hasSheet: summary.hasSheet,
        };
      }),
      hasMore: works.length > COMPOSER_WORKS_PAGE_SIZE,
    };
  }

  /**
   * La ruta del retrato, solo si algún compositor lo usa: así nunca sale uno pendiente de
   * aprobar ni otro archivo de la carpeta. El nombre ya llega validado.
   */
  async portraitPath(file: string): Promise<string> {
    const used = await this.prisma.composer.findFirst({
      where: { portraitFile: file },
      select: { id: true },
    });
    if (used === null) throw new AppException("PORTRAIT_NOT_FOUND", HttpStatus.NOT_FOUND);
    return join(this.#portraitsDir, file);
  }
}

const genreOf = (group: WorkGroup): Genre | null => (group === "OTHER" ? null : group);
