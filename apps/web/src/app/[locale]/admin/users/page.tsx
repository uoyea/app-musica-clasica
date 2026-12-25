import { setRequestLocale } from "next-intl/server";
import { Suspense } from "react";
import { AdminUsers } from "@/components/admin/admin-users";
import { privatePageMetadata } from "@/lib/page-metadata";

export const generateMetadata = privatePageMetadata("adminUsers");

export default async function AdminUsersPage({ params }: PageProps<"/[locale]/admin/users">) {
  setRequestLocale((await params).locale);
  return (
    // Los filtros se leen de la dirección, que solo se conoce en el navegador.
    <Suspense>
      <AdminUsers />
    </Suspense>
  );
}
