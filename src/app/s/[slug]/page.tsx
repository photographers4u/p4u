import type { Metadata } from "next";
import { cookies } from "next/headers";
import { notFound } from "next/navigation";
import { ClientSheet } from "@/components/contact-sheets/client-sheet";
import { SheetUnlockForm } from "@/components/contact-sheets/sheet-unlock-form";
import { SHEET_SLUG_PATTERN, sheetAccessCookieName } from "@/lib/contact-sheet";
import { getPublicSheet } from "@/server/services/contact-sheet";

type Props = { params: Promise<{ slug: string }> };

// Private per client: never cache or index.
export const dynamic = "force-dynamic";

async function load(slug: string) {
  if (!SHEET_SLUG_PATTERN.test(slug)) return null;
  const cookieStore = await cookies();
  return getPublicSheet(
    slug,
    cookieStore.get(sheetAccessCookieName(slug))?.value,
  );
}

export async function generateMetadata({ params }: Props): Promise<Metadata> {
  const data = await load((await params).slug);
  const robots = { index: false, follow: false };
  if (!data) return { title: "Contact Sheet", robots };
  return { title: `${data.title} · ${data.studioName}`, robots };
}

export default async function ContactSheetClientPage({ params }: Props) {
  const { slug } = await params;
  const data = await load(slug);
  if (!data) notFound();

  if (data.state === "closed") {
    return (
      <main className="flex min-h-svh items-center justify-center px-4 text-center">
        <div>
          <p className="text-xs font-medium tracking-widest text-slate-500 uppercase">
            {data.studioName}
          </p>
          <h1 className="mt-1 text-xl font-semibold">{data.title}</h1>
          <p className="mt-2 text-sm text-slate-600">
            This link has been closed. Contact your photographer if you need it.
          </p>
        </div>
      </main>
    );
  }
  if (data.state === "locked") {
    return (
      <SheetUnlockForm
        slug={slug}
        studioName={data.studioName}
        title={data.title}
      />
    );
  }
  return <ClientSheet sheet={data} />;
}
