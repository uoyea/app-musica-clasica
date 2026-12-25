import { setRequestLocale } from "next-intl/server";
import { Suspense } from "react";
import { AdminLogs } from "@/components/admin/admin-logs";
import { privatePageMetadata } from "@/lib/page-metadata";

export const generateMetadata = privatePageMetadata("adminLogs");

export default async function AdminLogsPage({ params }: PageProps<"/[locale]/admin/logs">) {
  setRequestLocale((await params).locale);
  return (
    // Los filtros se leen de la dirección, que solo se conoce en el navegador.
    <Suspense>
      <AdminLogs />
    </Suspense>
  );
}
