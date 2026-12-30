import { mkdir, writeFile } from "node:fs/promises";
import { join } from "node:path";
import type { AboutPartName, Paragraph, SheetDraft, SheetTranslation } from "@music/schemas";
import type {
  Combination,
  CombinationReport,
  EvaluatedSheet,
  EvaluationReport,
} from "./evaluation.js";

/** Los títulos de los apartados de «La obra» (specs/fichas-extensas.md). */
const PART_TITLES: Record<AboutPartName, string> = {
  ORIGIN: "Origen y composición",
  PREMIERE: "Estreno y recepción",
  LEGACY: "Legado",
};

/** El nombre de la carpeta de una combinación. Solo letras, cifras y guiones: nada de rutas. */
export function combinationFolder({ writer, reviewer }: Combination): string {
  const clean = (model: string) => model.replace(/[^a-z0-9]+/gi, "-").replace(/^-|-$/g, "");
  return `redacta-${clean(writer)}_repasa-${clean(reviewer)}`;
}

/** Guarda las fichas y el resumen en `<root>/<stamp>/`. Devuelve esa carpeta. */
export async function saveReport(
  root: string,
  stamp: string,
  report: EvaluationReport,
): Promise<string> {
  const folder = join(root, stamp);
  await mkdir(folder, { recursive: true });
  for (const entry of report.combinations) {
    const sub = join(folder, combinationFolder(entry.combination));
    await mkdir(sub, { recursive: true });
    for (const sheet of entry.sheets) {
      await writeFile(
        join(sub, `${sheet.work.wikidataId}.md`),
        sheetMarkdown(sheet, entry.combination, report.promptVersion),
      );
    }
  }
  await writeFile(join(folder, "resumen.md"), summaryMarkdown(stamp, report));
  return folder;
}

/** Una ficha de prueba, en castellano y catalán, con las fuentes de cada afirmación. */
export function sheetMarkdown(
  sheet: EvaluatedSheet,
  combination: Combination,
  promptVersion: string,
): string {
  const { work } = sheet.context;
  const lines = [
    `# ${work.titleEs}`,
    "",
    `${work.composer.name} · ${sheet.work.wikidataId} · redacta y traduce ${combination.writer} · repasa ${combination.reviewer} · instrucciones ${promptVersion}`,
    "",
  ];
  if (sheet.result.outcome === "FAILED") {
    lines.push(`Ha fallado: ${sheet.result.reason}.`, "");
    return lines.join("\n");
  }

  // Las fuentes se numeran por orden de aparición.
  const numbers = new Map<string, number>();
  const cite = (paragraph: Paragraph) =>
    paragraph.claims
      .map((claim) => {
        const refs = claim.fragmentIds.map((id) => {
          if (!numbers.has(id)) numbers.set(id, numbers.size + 1);
          return numbers.get(id);
        });
        return `${claim.text} [${refs.join(", ")}]`;
      })
      .join(" ");
  const section = (sheetText: SheetDraft | SheetTranslation) => {
    const out: string[] = [];
    const block = (heading: string, paragraphs: Paragraph[], deeper: Paragraph[]) => {
      out.push(heading, "", ...paragraphs.flatMap((p) => [cite(p), ""]));
      if (deeper.length > 0) {
        out.push("Para saber más:", "", ...deeper.flatMap((p) => [cite(p), ""]));
      }
    };
    if (sheetText.about) {
      out.push("### La obra", "");
      for (const part of sheetText.about.parts) {
        block(`#### ${PART_TITLES[part.part]}`, part.paragraphs, part.deeper);
      }
    }
    if (sheetText.overview) {
      block("### Cómo es", sheetText.overview.paragraphs, sheetText.overview.deeper);
    }
    if (sheetText.facts.length > 0) {
      out.push(
        "### Datos encontrados",
        "",
        ...sheetText.facts.map((f) => `- ${f.kind}: ${f.value}`),
      );
      out.push("");
    }
    return out;
  };

  lines.push("## Castellano", "", ...section(sheet.result.es));
  lines.push("## Català", "");
  if (sheet.result.ca === null) lines.push("Sin traducción: no salió completa.", "");
  else lines.push(...section(sheet.result.ca));

  const fragments = new Map(
    Object.values(sheet.context.fragments)
      .flat()
      .map((f) => [f.id, f]),
  );
  lines.push("## Fuentes", "");
  for (const [id, number] of numbers) {
    const fragment = fragments.get(id);
    if (fragment === undefined) continue;
    lines.push(
      `${number}. ${fragment.source.title}, «${fragment.section}»: ${fragment.source.url}`,
    );
  }
  lines.push("");
  return lines.join("\n");
}

const percent = (part: number, total: number) =>
  total === 0 ? "0" : `${part} (${Math.round((part / total) * 100)} %)`;

function row({ combination, sheets, ms }: CombinationReport): string {
  const done = sheets.filter((sheet) => sheet.result.outcome === "DONE");
  const sum = (pick: (sheet: EvaluatedSheet) => number) =>
    sheets.reduce((total, sheet) => total + pick(sheet), 0);
  const reviewed = sum((sheet) => sheet.job.stats.reviewed);
  const cells = [
    combination.writer,
    combination.reviewer,
    done.length,
    sheets.length - done.length,
    `${Math.round(ms / sheets.length / 1000)} s`,
    reviewed,
    percent(
      sum((sheet) => sheet.job.stats.removed),
      reviewed,
    ),
    percent(
      sum((sheet) => sheet.job.stats.copied),
      reviewed,
    ),
    sum((sheet) => sheet.job.stats.invalidResponses),
    sum((sheet) => sheet.job.stats.rewritten),
    done.filter((sheet) => sheet.result.outcome === "DONE" && sheet.result.ca !== null).length,
  ];
  return `| ${cells.join(" | ")} |`;
}

/** El resumen de la evaluación: una fila por combinación, los fallos y las obras sin contexto. */
export function summaryMarkdown(stamp: string, report: EvaluationReport): string {
  const lines = [
    `# Evaluación de modelos, ${stamp}`,
    "",
    `Fichas normales, instrucciones ${report.promptVersion}. No se han entregado ni han pasado las comprobaciones del servidor (las cifras, por ejemplo).`,
    "",
    "| Redacta y traduce | Repasa | Hechas | Fallidas | Tiempo medio por ficha | Afirmaciones repasadas | Quitadas por el repaso | Quitadas por copia | Respuestas no válidas | Redactadas otra vez | Con catalán |",
    "| --- | --- | --- | --- | --- | --- | --- | --- | --- | --- | --- |",
    ...report.combinations.map(row),
    "",
  ];
  const failures = report.combinations.flatMap(({ combination, sheets }) =>
    sheets.flatMap((sheet) =>
      sheet.result.outcome === "FAILED"
        ? [
            `- ${combination.writer} y ${combination.reviewer}: ${sheet.work.title} (${sheet.work.wikidataId}), ${sheet.result.reason}`,
          ]
        : [],
    ),
  );
  if (failures.length > 0) lines.push("## Fichas fallidas", "", ...failures, "");
  if (report.skipped.length > 0) {
    lines.push(
      "## Obras sin contexto",
      "",
      ...report.skipped.map(
        ({ work, reason }) => `- ${work.title} (${work.wikidataId}): ${reason}`,
      ),
      "",
    );
  }
  return lines.join("\n");
}
