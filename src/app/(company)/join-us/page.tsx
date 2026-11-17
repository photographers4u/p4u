import { ShieldCheck, Users, Zap } from "lucide-react";
import Image from "next/image";
import Link from "next/link";
import {
  CtaPanel,
  container,
  DarkFeatureSection,
  GradientPanel,
  InfoCard,
  MarketingHeading,
  MarketingLead,
  marketingFont,
  pillDark,
} from "@/components/marketing/marketing-ui";
import { cn } from "@/lib/utils";

const stats = [
  { label: "Verified pros", value: "1.2k+" },
  { label: "Commission", value: "0%" },
  { label: "Registration fee", value: "Free" },
  { label: "Cities", value: "Pune+" },
];

const benefits = [
  {
    icon: ShieldCheck,
    title: "Verified profiles",
    description:
      "Our 2-3 day manual verification ensures a community of high-quality professionals.",
  },
  {
    icon: Zap,
    title: "100% free forever",
    description:
      "No registration fees, no lead charges, and zero commission on your bookings.",
  },
  {
    icon: Users,
    title: "Direct support",
    description:
      "Facing issues? Contact our dedicated help desk via email or phone instantly.",
  },
];

export default function Photographers4uJoinPage() {
  return (
    <main className={cn(marketingFont, "bg-white")}>
      <section className={cn(container, "py-16 lg:py-28")}>
        <MarketingHeading as="h1" className="max-w-5xl">
          Your work deserves to be discovered
        </MarketingHeading>
        <MarketingLead className="mt-10">
          Join Photographers4U, the zero-commission platform where you showcase
          your portfolio, reach local clients, and grow your business completely
          for free.
        </MarketingLead>
        <div className="mt-10 flex flex-wrap gap-3">
          <Link href="/become-a-photographer" className={pillDark}>
            Register as a photographer
          </Link>
          <Link href="/" className={pillDark}>
            Explore the platform
          </Link>
        </div>
      </section>

      <section className={cn(container, "pb-16 lg:pb-24")}>
        <div className="relative aspect-21/9 overflow-hidden bg-neutral-100">
          <Image
            src="/background.png"
            alt="Professional photography workflow"
            fill
            className="object-cover"
            sizes="100vw"
          />
        </div>
      </section>

      <section className="mx-auto w-full max-w-[1400px] px-4 py-16 sm:px-8 lg:py-24">
        <MarketingHeading>The platform built for you</MarketingHeading>
        <div className="mt-10 grid gap-5 lg:grid-cols-2">
          <InfoCard title="Direct client connection">
            We don&apos;t act as a middleman. We provide your information to the
            customer, letting you negotiate your own rates and handle payments
            directly.
          </InfoCard>
          <InfoCard title="Smart lead filtering">
            Get discovered through our location, budget, and category filters.
            Receive leads that actually match your expertise and pricing.
          </InfoCard>
        </div>
      </section>

      <section className={cn(container, "pb-16 lg:pb-24")}>
        <GradientPanel tone="blossom" className="px-6 py-14 sm:px-16 sm:py-20">
          <dl className="grid grid-cols-2 gap-10 lg:grid-cols-4">
            {stats.map((stat) => (
              <div key={stat.label} className="flex flex-col-reverse">
                <dt className="mt-3 text-lg text-neutral-800">{stat.label}</dt>
                <dd className="text-5xl font-medium tracking-tight text-neutral-900 sm:text-7xl">
                  {stat.value}
                </dd>
              </div>
            ))}
          </dl>
        </GradientPanel>
      </section>

      <DarkFeatureSection
        title="Why photographers join"
        lead="Everything you need to get found and get booked, without paying a rupee."
        items={benefits}
      />

      <CtaPanel
        tone="mango"
        title="Ready to showcase your work?"
        lead="Join Photographers4U today. Our verification team is standing by to help you go live."
        actions={[
          { label: "Register now", href: "/become-a-photographer" },
          { label: "Contact support", href: "/contact", variant: "light" },
        ]}
      />
    </main>
  );
}
