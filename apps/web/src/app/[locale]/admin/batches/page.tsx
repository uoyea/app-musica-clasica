import { setRequestLocale } from "next-intl/server";
import { Suspense } from "react";
import { AdminBatches } from "@/components/admin/admin-batches";
import { privatePageMetadata } from "@/lib/page-metadata";

export const generateMetadata = privatePageMetadata("adminBatches");

export default async function AdminBatchesPage({ params }: PageProps<"/[locale]/admin/batches">) {
  setRequestLocale((await params).locale);
  return (
    // La página de las peticiones se lee de la dirección, que solo se conoce en el navegador.
    <Suspense>
      <AdminBatches />
    </Suspense>
  );
}
