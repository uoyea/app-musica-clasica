import { setRequestLocale } from "next-intl/server";
import { Suspense } from "react";
import { AdminOverview } from "@/components/admin/admin-overview";
import { privatePageMetadata } from "@/lib/page-metadata";

export const generateMetadata = privatePageMetadata("adminOverview");

export default async function AdminOverviewPage({ params }: PageProps<"/[locale]/admin">) {
  setRequestLocale((await params).locale);
  return (
    // Los filtros se leen de la dirección, que solo se conoce en el navegador.
    <Suspense>
      <AdminOverview />
    </Suspense>
  );
}
