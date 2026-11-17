import { Clock, Mail, MapPin, Phone } from "lucide-react";
import {
  CtaPanel,
  container,
  InfoCard,
  MarketingHeading,
  MarketingLead,
  marketingFont,
} from "@/components/marketing/marketing-ui";
import { siteConfig } from "@/config/site";
import { cn } from "@/lib/utils";

export default function ContactPage() {
  const { support, phone, address } = siteConfig.contact;

  return (
    <main className={cn(marketingFont, "bg-white")}>
      <section className={cn(container, "py-16 lg:py-28")}>
        <MarketingHeading as="h1" className="max-w-5xl">
          We&apos;re here to help you build your creative career
        </MarketingHeading>
        <MarketingLead className="mt-10">
          Facing issues with registration? Have a question about how we work?
          Reach out to our team directly and we&apos;ll point you in the right
          direction.
        </MarketingLead>
      </section>

      <section className={cn(container, "pb-8")}>
        <div className="grid gap-5 md:grid-cols-2">
          <InfoCard
            icon={Mail}
            title="Email support"
            link={{ label: support, href: `mailto:${support}` }}
          >
            Write to us about your account, your profile or P4U Studio.
          </InfoCard>
          <InfoCard
            icon={Phone}
            title="Call us"
            link={{ label: phone, href: `tel:${phone.replace(/\s/g, "")}` }}
          >
            Talk to the team for onboarding and product questions.
          </InfoCard>
          <InfoCard icon={Clock} title="Response time">
            We typically respond within 24 hours.
          </InfoCard>
          <InfoCard icon={MapPin} title="Location">
            {address.city}, {address.country}
          </InfoCard>
        </div>
      </section>

      <CtaPanel
        tone="mint"
        title="Running a photography studio?"
        lead="P4U Studio brings enquiries, bookings, crew and deliveries into one workspace."
        actions={[
          { label: "Explore P4U Studio", href: "/p4u-studio" },
          { label: "Find photographers", href: "/", variant: "light" },
        ]}
      />
    </main>
  );
}
