import { setRequestLocale } from "next-intl/server";
import { ProfilePanel } from "@/components/profile-panel";
import { privatePageMetadata } from "@/lib/page-metadata";

export const generateMetadata = privatePageMetadata("profile");

export default async function ProfilePage({ params }: PageProps<"/[locale]/profile">) {
  setRequestLocale((await params).locale);
  return (
    <main className="mx-auto flex w-full max-w-lg flex-1 flex-col px-5 py-8">
      <ProfilePanel />
    </main>
  );
}
