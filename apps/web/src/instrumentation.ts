import { readLegalOwner } from "./config/server-env";

/** Al arrancar el servidor: sin responsable legal no se puede publicar la web. */
export function register() {
  readLegalOwner();
}
