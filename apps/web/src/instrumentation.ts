import { readLegalOwner, readSiteUrl } from "./config/server-env";

/** Al arrancar el servidor: sin responsable legal ni dirección pública no se puede publicar la web. */
export function register() {
  readLegalOwner();
  readSiteUrl();
}
