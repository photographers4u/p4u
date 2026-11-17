import type { Metadata } from "next";
import { headers } from "next/headers";
import Image from "next/image";
import { redirect } from "next/navigation";
import { Footer } from "@/components/footer";
import {
  container,
  GradientPanel,
  MarketingHeading,
  MarketingLead,
  marketingFont,
  softCard,
} from "@/components/marketing/marketing-ui";
import { MobileBottomNav } from "@/components/mobile-bottom-nav";
import Navbar from "@/components/navbar";
import {
  PhotographerJoinCard,
  type PhotographerJoinState,
} from "@/components/photographer-join-card";
import { siteConfig } from "@/config/site";
import { isAdminPanelRole } from "@/lib/admin-role";
import { needsDisplayName } from "@/lib/phone";
import { cn } from "@/lib/utils";
import { getAuthSession } from "@/server/auth/session";

const title = "Become a photographer on Photographers4U";
const description =
  "List your photography for free, get enquiries from clients across India, and run your shoots from P4U Studio.";

export const metadata: Metadata = {
  title,
  description,
  alternates: { canonical: "/become-a-photographer" },
  openGraph: {
    title: `${title} | ${siteConfig.name}`,
    description,
    url: "/become-a-photographer",
    images: [siteConfig.ogImage],
  },
};

const BENEFITS = [
  {
    image: "/become-a-photographer/verified-badge.png",
    title: "Free profile and portfolio",
    body: "Show your best work and let clients contact you directly.",
  },
  {
    image: "/become-a-photographer/handshake.png",
    title: "Enquiries from real clients",
    body: "Weddings, portraits, events and brands searching in your city.",
  },
  {
    image: "/become-a-photographer/calendar.png",
    title: "P4U Studio to run your shoots",
    body: "Enquiries, projects, team and deliveries in one place.",
  },
] as const;

export default async function BecomePhotographerPage() {
  const session = await getAuthSession({ headers: await headers() });
  const user = session?.user;

  if (user && isAdminPanelRole(user.role)) {
    redirect("/admin");
  }

  // Photographers who already verified their number have nothing to do here.
  if (user?.role === "photographer" && user.phoneNumberVerified) {
    redirect("/studio");
  }

  const state: PhotographerJoinState = !user
    ? { kind: "signed-out" }
    : user.phoneNumber && user.phoneNumberVerified
      ? {
          kind: "ready",
          name: needsDisplayName(user.name) ? "there" : user.name,
          phoneNumber: user.phoneNumber,
        }
      : {
          kind: "needs-phone",
          name: needsDisplayName(user.name) ? "there" : user.name,
        };

  return (
    <>
      <Navbar session={session} />
      <MobileBottomNav session={session} />
      <main className={cn(marketingFont, "bg-white max-md:pb-24")}>
        <section
          className={cn(
            container,
            "grid items-start gap-12 py-16 lg:grid-cols-[1.1fr_1fr] lg:gap-20 lg:py-28",
          )}
        >
          <div>
            <MarketingHeading as="h1">
              Get booked for the shoots you love
            </MarketingHeading>
            <MarketingLead className="mt-10">
              Join India&apos;s growing network of verified photographers.
              Showcase your work, get found by clients in your city, and manage
              every booking from one place.
            </MarketingLead>
          </div>

          <GradientPanel tone="dusk" className="p-4 sm:p-10">
            <PhotographerJoinCard state={state} />
          </GradientPanel>
        </section>

        <section className={cn(container, "pb-20 lg:pb-32")}>
          <ul className="grid gap-5 lg:grid-cols-3">
            {BENEFITS.map(({ image, title: benefitTitle, body }) => (
              <li key={benefitTitle} className={cn(softCard, "flex flex-col")}>
                <Image
                  src={image}
                  alt=""
                  width={64}
                  height={64}
                  className="size-16 object-contain"
                />
                <h2 className="mt-8 text-2xl leading-snug font-medium text-neutral-900 sm:text-3xl">
                  {benefitTitle}
                </h2>
                <p className="mt-4 text-lg leading-relaxed text-neutral-700 sm:text-xl">
                  {body}
                </p>
              </li>
            ))}
          </ul>
        </section>
      </main>
      <Footer />
    </>
  );
}
