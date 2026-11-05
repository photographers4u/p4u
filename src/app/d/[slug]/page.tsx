import type { Metadata } from "next";
import { cookies, headers } from "next/headers";
import { notFound } from "next/navigation";
import { DeliveryPageView } from "@/components/deliveries/delivery-page-view";
import { DeliveryUnlockForm } from "@/components/deliveries/delivery-unlock-form";
import { deliveryUnlockCookieName } from "@/lib/delivery";
import { getAuthSession } from "@/server/auth/session";
import { getPublicDelivery } from "@/server/services/studio-delivery";
import { DELIVERY_SLUG_PATTERN } from "@/zod/schema/studio-delivery";

type Props = { params: Promise<{ slug: string }> };

async function load(slug: string) {
  if (!DELIVERY_SLUG_PATTERN.test(slug)) return null;

  const [session, cookieStore] = await Promise.all([
    getAuthSession({ headers: await headers() }),
    cookies(),
  ]);

  return getPublicDelivery(slug, {
    viewerUserId: session?.user.id ?? null,
    unlockCookie: cookieStore.get(deliveryUnlockCookieName(slug))?.value,
  });
}

export async function generateMetadata({ params }: Props): Promise<Metadata> {
  const data = await load((await params).slug);
  const robots = { index: false, follow: false };

  if (!data) return { title: "Deliverables", robots };
  if (data.locked)
    return { title: `${data.studioName} · Deliverables`, robots };

  return {
    title: `${data.delivery.name} · ${data.studioName}`,
    robots,
    openGraph: {
      title: data.delivery.name,
      description: `Your deliverables from ${data.studioName}`,
      images: data.delivery.design.coverUrl
        ? [data.delivery.design.coverUrl]
        : undefined,
    },
  };
}

export default async function DeliveryPage({ params }: Props) {
  const { slug } = await params;
  const data = await load(slug);

  if (!data) notFound();

  const { delivery, studioName } = data;

  if (data.locked) {
    return (
      <DeliveryUnlockForm
        slug={slug}
        studioName={studioName}
        hint={delivery.password?.hint ?? null}
      />
    );
  }

  return (
    <main className="min-h-svh">
      {data.isOwnerPreview && delivery.status !== "live" && (
        <div className="sticky top-0 z-20 bg-amber-400 px-4 py-2 text-center text-xs font-medium text-amber-950">
          Preview: this page is{" "}
          {delivery.status === "draft" ? "a draft" : "archived"} and only you
          can see it. Make it live in Studio to share it.
        </div>
      )}
      <DeliveryPageView
        name={delivery.name}
        studioName={studioName}
        theme={delivery.theme}
        design={delivery.design}
        blocks={delivery.blocks}
        className="min-h-svh"
      />
    </main>
  );
}
