import { createReadStream } from "node:fs";
import { stat } from "node:fs/promises";
import { extname } from "node:path";
import { Controller, Get, Header, HttpStatus, Param, Query, StreamableFile } from "@nestjs/common";
import { ApiTags } from "@nestjs/swagger";
import {
  type CodeParam,
  CodeParamSchema,
  type ComposerDetail,
  type ComposerWorks,
  type ComposerWorksQuery,
  ComposerWorksQuerySchema,
  type LocaleQuery,
  LocaleQuerySchema,
  PortraitFileSchema,
  type WorkDetail,
} from "@music/schemas";
import { Public } from "../auth/auth.decorators.js";
import { AppException } from "../common/app-exception.js";
import { CatalogService } from "./catalog.service.js";

// Todos son públicos: enseñan lo que ya está en el catálogo, que se puede leer sin cuenta, y no
// usan la IA (F-02, F-03 y F-23).

@ApiTags("catalog")
@Controller("works")
export class WorksController {
  constructor(private readonly catalog: CatalogService) {}

  @Get(":code")
  @Public()
  work(
    @Param({ schema: CodeParamSchema }) { code }: CodeParam,
    @Query({ schema: LocaleQuerySchema }) { locale }: LocaleQuery,
  ): Promise<WorkDetail> {
    return this.catalog.work(code, locale);
  }
}

@ApiTags("catalog")
@Controller("composers")
export class ComposersController {
  constructor(private readonly catalog: CatalogService) {}

  @Get(":code")
  @Public()
  composer(
    @Param({ schema: CodeParamSchema }) { code }: CodeParam,
    @Query({ schema: LocaleQuerySchema }) { locale }: LocaleQuery,
  ): Promise<ComposerDetail> {
    return this.catalog.composer(code, locale);
  }

  @Get(":code/works")
  @Public()
  works(
    @Param({ schema: CodeParamSchema }) { code }: CodeParam,
    @Query({ schema: ComposerWorksQuerySchema }) query: ComposerWorksQuery,
  ): Promise<ComposerWorks> {
    return this.catalog.composerWorks(code, query);
  }
}

const CONTENT_TYPES: Record<string, string> = {
  ".jpg": "image/jpeg",
  ".png": "image/png",
  ".webp": "image/webp",
};

@ApiTags("catalog")
@Controller("portraits")
export class PortraitsController {
  constructor(private readonly catalog: CatalogService) {}

  // Los retratos los sirve la propia app: el navegador nunca se conecta a Wikimedia (precarga).
  @Get(":file")
  @Public()
  @Header("Cache-Control", "public, max-age=604800")
  async portrait(@Param("file") raw: string): Promise<StreamableFile> {
    // Se valida aquí, con Zod: un nombre que no tiene la forma de la copia (como «../.env») es un
    // retrato que no existe, sin dar más pistas.
    const parsed = PortraitFileSchema.safeParse({ file: raw });
    if (!parsed.success) throw new AppException("PORTRAIT_NOT_FOUND", HttpStatus.NOT_FOUND);
    const { file } = parsed.data;
    const path = await this.catalog.portraitPath(file);
    const info = await stat(path).catch(() => null);
    if (info === null || !info.isFile()) {
      throw new AppException("PORTRAIT_NOT_FOUND", HttpStatus.NOT_FOUND);
    }
    return new StreamableFile(createReadStream(path), {
      type: CONTENT_TYPES[extname(file)]!,
      length: info.size,
    });
  }
}
