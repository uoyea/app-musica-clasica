import type { ReactNode } from "react";
import { AdminShell } from "@/components/admin/admin-shell";

/**
 * Panel del SuperAdmin (F-18). El token solo está en el navegador, así que el servidor no sabe
 * quién es: la comprobación de la página es de cortesía y la seguridad está en la API.
 */
export default function AdminLayout({ children }: { children: ReactNode }) {
  return <AdminShell>{children}</AdminShell>;
}
