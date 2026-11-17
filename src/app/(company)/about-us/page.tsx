import { IndianRupee, Search, ShieldCheck } from "lucide-react";
import Image from "next/image";
import {
  CtaPanel,
  container,
  DarkFeatureSection,
  InfoCard,
  MarketingHeading,
  MarketingLead,
  marketingFont,
} from "@/components/marketing/marketing-ui";
import { cn } from "@/lib/utils";

const highlights = [
  {
    icon: ShieldCheck,
    title: "Manual verification",
    description:
      "Every profile is vetted within 2-3 days for quality assurance.",
  },
  {
    icon: Search,
    title: "Lead generation",
    description:
      "A search-first approach that prioritizes your work and location.",
  },
  {
    icon: IndianRupee,
    title: "Zero commission",
    description: "Free for photographers and customers. No hidden charges.",
  },
];

export default function Photographers4uAboutPage() {
  return (
    <main className={cn(marketingFont, "bg-white")}>
      <section className={cn(container, "py-16 lg:py-28")}>
        <MarketingHeading as="h1" className="max-w-6xl">
          Connecting visionaries with the clients who value them most
        </MarketingHeading>
        <MarketingLead className="mt-10">
          Photographers4U is a dedicated discovery platform designed to bridge
          the gap between talented photographers and potential clients. We are
          information providers, not middlemen.
        </MarketingLead>
      </section>

      <section className={cn(container, "pb-16 lg:pb-24")}>
        <div className="relative aspect-21/9 overflow-hidden bg-neutral-100">
          <Image
            src="https://images.unsplash.com/photo-1493863641943-9b68992a8d07?w=1600&fit=crop"
            alt="Photographer framing a shot"
            fill
            unoptimized
            className="object-cover"
            sizes="100vw"
          />
        </div>
      </section>

      <section className="mx-auto w-full max-w-[1400px] px-4 py-16 sm:px-8 lg:py-24">
        <MarketingHeading>Our ecosystem</MarketingHeading>
        <div className="mt-10 grid gap-5 lg:grid-cols-2">
          <InfoCard title="Curated discovery">
            We don&apos;t believe in cluttered directories. Our platform uses
            location, budget, and category filters to ensure customers find the
            exact match for their specific project needs.
          </InfoCard>
          <InfoCard title="Absolute independence">
            Photographers retain full control. From negotiating your own rates
            to handling your own payments, we empower you to run your business
            your way with zero commission or registration fees.
          </InfoCard>
        </div>
      </section>

      <DarkFeatureSection
        title="Built on trust, not commission"
        lead="What every photographer and client gets on Photographers4U."
        items={highlights}
      />

      <CtaPanel
        tone="aurora"
        title="Grow your photography business."
        lead="Join a community of professionals who are getting discovered every day. No fees, just leads."
        actions={[
          { label: "Register free", href: "/become-a-photographer" },
          { label: "Get support", href: "/contact", variant: "light" },
        ]}
      />
    </main>
  );
}
