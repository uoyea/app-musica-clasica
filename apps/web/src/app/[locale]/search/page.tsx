import { setRequestLocale } from "next-intl/server";
import { Suspense } from "react";
import { SearchResults } from "@/components/search-results";
import { privatePageMetadata } from "@/lib/page-metadata";

export const generateMetadata = privatePageMetadata("search");

/**
 * Los resultados se piden desde el navegador: así la API ve la IP de cada persona para el límite
 * de búsquedas, y no la del servidor de la web.
 */
export default async function SearchPage({ params }: PageProps<"/[locale]/search">) {
  setRequestLocale((await params).locale);
  return (
    <main className="mx-auto flex w-full max-w-3xl flex-1 flex-col gap-6 px-5 py-10 sm:px-8">
      <Suspense>
        <SearchResults />
      </Suspense>
    </main>
  );
}
