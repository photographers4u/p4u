import { Sparkles } from "lucide-react";
import type { Metadata } from "next";
import Image from "next/image";
import { headers } from "next/headers";
import { redirect } from "next/navigation";
import { Footer } from "@/components/footer";
import { MobileBottomNav } from "@/components/mobile-bottom-nav";
import Navbar from "@/components/navbar";
import {
  PhotographerJoinCard,
  type PhotographerJoinState,
} from "@/components/photographer-join-card";
import { siteConfig } from "@/config/site";
import { isAdminPanelRole } from "@/lib/admin-role";
import { playfairDisplay } from "@/lib/fonts";
import { needsDisplayName } from "@/lib/phone";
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
      <main className="min-h-screen bg-linear-to-b from-slate-50 to-white max-md:pb-24">
        <section className="mx-auto grid w-full max-w-6xl items-center gap-10 px-4 py-10 sm:px-6 sm:py-16 lg:grid-cols-[1.1fr_1fr] lg:gap-16 lg:px-8 lg:py-20">
          <div>
            <h1
              className="mt-5 text-4xl font-semibold leading-tight text-balance text-slate-950 sm:text-5xl"
              style={playfairDisplay.style}
            >
              Get booked for the shoots you love
            </h1>
            <p className="mt-4 max-w-xl text-base leading-7 text-slate-600 sm:text-lg">
              Join India&apos;s growing network of verified photographers.
              Showcase your work, get found by clients in your city, and manage
              every booking from one place.
            </p>

            <ul className="mt-8 space-y-4">
              {BENEFITS.map(({ image, title: benefitTitle, body }) => (
                <li key={benefitTitle} className="flex items-center gap-4">
                  <span className="flex size-16 shrink-0 items-center justify-center rounded-2xl  sm:size-18">
                    <Image
                      src={image}
                      alt=""
                      width={56}
                      height={56}
                      className="size-12 object-contain sm:size-14"
                    />
                  </span>
                  <span>
                    <span className="block text-sm font-semibold text-slate-900 sm:text-base">
                      {benefitTitle}
                    </span>
                    <span className="block text-sm text-slate-600">{body}</span>
                  </span>
                </li>
              ))}
            </ul>
          </div>

          <PhotographerJoinCard state={state} />
        </section>
      </main>
      <Footer />
    </>
  );
}
