import { join } from "node:path";
import { writeFileAtomic } from "../../catalog/catalog-files.js";
import { loadRootEnv, networkContact, runCommand } from "../../catalog/cli.js";
import { PoliteHttp } from "../../catalog/polite-http.js";
import { type LibraryHttp, fetchLibrary } from "./library-fetch.js";
import { libraryDir, logger, readLibraryIndex, readLibraryTexts } from "./library-files.js";
import { LIBRARY_HOSTS } from "./library-index.js";

/** Lo más que puede ocupar una respuesta (specs/rag-parte-2.md, «Descarga»). */
const MAX_BYTES = 5 * 1024 * 1024;

/**
 * pnpm sources:fetch (specs/rag-parte-2.md): descarga una vez los textos del manual y los libros
 * del índice, los limpia y los deja en data/sources/texts para revisarlos y subirlos. Es un
 * comando de preparación: la app nunca descarga estos textos mientras funciona.
 */
runCommand(async () => {
  loadRootEnv();
  const contact = networkContact();
  const dir = libraryDir();
  const index = await readLibraryIndex(dir);

  const polite = new PoliteHttp({
    userAgent: `app-musica-clasica-sources/1.0 (${contact})`,
    allowedHosts: LIBRARY_HOSTS,
    minIntervalMs: 1000,
    maxRetries: 2,
    timeoutMs: 10_000,
    maxWaitMs: 60_000,
    maxJsonBytes: MAX_BYTES,
  });
  const http: LibraryHttp = {
    getText: async (url) => new TextDecoder().decode((await polite.getBytes(url, MAX_BYTES)).bytes),
    getJson: (url) => polite.getJson(url),
  };

  const fetched = await fetchLibrary(index, http, await readLibraryTexts(dir, index));
  for (const { path, text, status } of fetched) {
    if (status === "UNCHANGED") continue;
    await writeFileAtomic(join(dir, path), `${text}\n`);
    if (status === "CHANGED") logger.warn(`Ha cambiado: ${path}. Revisa sus partes y huellas.`);
  }
  const count = (status: string) => fetched.filter((f) => f.status === status).length;
  logger.log(
    `${fetched.length} textos: ${count("NEW")} nuevos, ${count("CHANGED")} cambiados y ` +
      `${count("UNCHANGED")} sin cambios. El índice no se toca.`,
  );
});
