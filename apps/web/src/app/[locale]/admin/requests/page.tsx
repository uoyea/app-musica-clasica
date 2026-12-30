import { setRequestLocale } from "next-intl/server";
import { Suspense } from "react";
import { AdminRequests } from "@/components/admin/admin-requests";
import { privatePageMetadata } from "@/lib/page-metadata";

export const generateMetadata = privatePageMetadata("adminRequests");

export default async function AdminRequestsPage({ params }: PageProps<"/[locale]/admin/requests">) {
  setRequestLocale((await params).locale);
  return (
    // La página se lee de la dirección, que solo se conoce en el navegador.
    <Suspense>
      <AdminRequests />
    </Suspense>
  );
}
