import type { Metadata, Route } from "next";
import Link from "next/link";
import { Footer } from "@/components/footer";
import {
  container,
  gradientStyle,
  MarketingHeading,
  MarketingLead,
  marketingFont,
  pillDark,
  STUDIO_STRIPES,
} from "@/components/marketing/marketing-ui";
import {
  StudioPlanGrid,
  StudioPlanIncludes,
} from "@/components/marketing/studio-plans";
import { siteConfig } from "@/config/site";
import { cn } from "@/lib/utils";
import { getPublicStudioPlans } from "@/server/services/studio-pricing";
import {
  DEMO_HREF,
  PLAN_INCLUDES,
  START_HREF,
} from "../p4u-studio/_components/content";
import { LandingNav } from "../p4u-studio/_components/landing-nav";

/** Plans are edited by admins; pick up price changes within five minutes. */
export const revalidate = 300;

const title = "Pricing – P4U Studio";
const description =
  "Simple pricing for P4U Studio: a booking page for your Instagram bio, plus quotes, follow-ups and bookings in one place. Start for free.";

export const metadata: Metadata = {
  title: { absolute: title },
  description,
  alternates: { canonical: "/pricing" },
  openGraph: {
    title,
    description,
    url: "/pricing",
    images: [siteConfig.ogImage],
  },
};

export default async function PricingPage() {
  const plans = await getPublicStudioPlans();

  return (
    <div className={cn(marketingFont, "bg-white")}>
      <LandingNav />
      <main>
        <section className={cn(container, "py-16 lg:py-24")}>
          <MarketingHeading as="h1" className="max-w-4xl">
            Simple pricing for your studio
          </MarketingHeading>
          <MarketingLead className="mt-8">
            A booking page for your Instagram bio, plus quotes, follow-ups, crew
            schedules and client payments in one workspace. Start for free, then
            pick the plan that fits your studio.
          </MarketingLead>

          <div className="mt-14 space-y-5">
            <StudioPlanGrid
              plans={plans}
              startHref={START_HREF}
              demoHref={DEMO_HREF}
            />
            <StudioPlanIncludes
              items={PLAN_INCLUDES}
              link={{
                label: "See how it works",
                href: "/p4u-studio#how-it-works",
              }}
            />
          </div>
        </section>

        <section className={cn(container, "pb-20 lg:pb-32")}>
          <div
            className="relative overflow-hidden rounded-[32px] px-6 py-16 sm:px-16 sm:py-20"
            style={gradientStyle("lagoon")}
          >
            <div
              className={cn("absolute inset-0", STUDIO_STRIPES)}
              aria-hidden
            />
            <div className="relative">
              <MarketingHeading className="max-w-3xl">
                Not sure which plan fits?
              </MarketingHeading>
              <p className="mt-6 max-w-2xl text-lg leading-relaxed text-neutral-800 sm:text-xl">
                Tell us how your studio works and we will walk you through P4U
                Studio with your own projects in mind.
              </p>
              <div className="mt-10 flex flex-wrap gap-3">
                <Link href={DEMO_HREF as Route} className={pillDark}>
                  Book a demo
                </Link>
                <Link
                  href={"/p4u-studio" as Route}
                  className="inline-flex h-14 items-center justify-center rounded-full bg-white px-8 text-lg font-medium text-neutral-900 transition hover:bg-neutral-100 sm:h-16"
                >
                  Explore P4U Studio
                </Link>
              </div>
            </div>
          </div>
        </section>
      </main>
      <Footer />
    </div>
  );
}
