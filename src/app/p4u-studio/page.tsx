import { ArrowRight, Plus } from "lucide-react";
import type { Metadata, Route } from "next";
import Image from "next/image";
import Link from "next/link";
import type { ReactNode } from "react";
import { InstagramGlyph, WhatsAppGlyph } from "@/components/brand-icons";
import { Footer } from "@/components/footer";
import {
  container,
  type GradientTone,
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
import { whatsAppChatUrl } from "@/lib/whatsapp-chat";
import { getPublicStudioPlans } from "@/server/services/studio-pricing";
import {
  formatProofNumber,
  getStudioProof,
} from "@/server/services/studio-proof";
import {
  DEMO_HREF,
  DEMO_VIDEO,
  FAQS,
  PLAN_INCLUDES,
  PROOF_MIN,
  START_HREF,
  STEPS,
  TESTIMONIALS,
} from "./_components/content";
import { LandingNav } from "./_components/landing-nav";
import {
  HeroBookingPhone,
  StepBookedMock,
  StepEnquiryMock,
  StepQuoteMock,
} from "./_components/mockups";

/** Plans and proof numbers are live; refresh them every five minutes. */
export const revalidate = 300;

const title = "P4U Studio – A booking page for your Instagram bio";
const description =
  "Put a booking page in your Instagram bio. Clients send their date, venue and budget, you quote on WhatsApp, follow up and book the shoot, all in P4U Studio.";

export const metadata: Metadata = {
  title: { absolute: title },
  description,
  alternates: { canonical: "/p4u-studio" },
  openGraph: {
    title,
    description,
    url: "/p4u-studio",
    images: [siteConfig.ogImage],
  },
};

const CTA_LABEL = "Create my free booking page";

/** The main call to action, with the WhatsApp sign-up spelled out. */
function StartCta({ className }: { className?: string }) {
  return (
    <div className={className}>
      <Link href={START_HREF as Route} className={pillDark}>
        {CTA_LABEL}
        <ArrowRight className="ml-2 size-5" />
      </Link>
      <p className="mt-4 flex items-center gap-2 text-base text-neutral-500">
        <WhatsAppGlyph className="size-4 text-[#25D366]" />
        Sign up with a code on WhatsApp. No password.
      </p>
    </div>
  );
}

function SectionHeading({
  eyebrow,
  title,
  lead,
}: {
  eyebrow: string;
  title: ReactNode;
  lead?: ReactNode;
}) {
  return (
    <div>
      <p className="text-lg font-medium text-neutral-500">{eyebrow}</p>
      <MarketingHeading className="mt-3 max-w-4xl">{title}</MarketingHeading>
      {lead ? <MarketingLead className="mt-6">{lead}</MarketingLead> : null}
    </div>
  );
}

// 1. Hero ---------------------------------------------------------------------

function Hero() {
  return (
    <section className={cn(container, "pt-12 pb-16 lg:pt-20 lg:pb-24")}>
      <div className="grid items-center gap-14 lg:grid-cols-[1.1fr_1fr] lg:gap-16">
        <div>
          <p className="flex items-center gap-2 text-lg font-medium text-neutral-500">
            <InstagramGlyph className="size-5" />
            P4U Studio for photographers
          </p>
          <MarketingHeading as="h1" className="mt-5">
            Your Instagram bio link that books shoots.
          </MarketingHeading>
          <MarketingLead className="mt-8">
            Put one link in your bio. Clients send their date, venue and budget;
            you quote on WhatsApp, follow up and book the shoot, all from P4U
            Studio.
          </MarketingLead>
          <StartCta className="mt-10" />
        </div>

        <div
          className="relative overflow-hidden rounded-[32px] px-6 py-12 sm:py-16"
          style={gradientStyle("sunrise")}
        >
          <div className={cn("absolute inset-0", STUDIO_STRIPES)} aria-hidden />
          <div className="relative">
            <HeroBookingPhone />
          </div>
        </div>
      </div>
    </section>
  );
}

// 2. Three steps --------------------------------------------------------------

const STEP_VISUALS: { mock: () => ReactNode; tone: GradientTone }[] = [
  { mock: StepEnquiryMock, tone: "dusk" },
  { mock: StepQuoteMock, tone: "mint" },
  { mock: StepBookedMock, tone: "lagoon" },
];

function Steps() {
  return (
    <section
      id="how-it-works"
      className={cn(container, "scroll-mt-20 py-16 lg:py-24")}
    >
      <SectionHeading
        eyebrow="How it works"
        title="From bio link to booked shoot in three steps"
      />
      <ol className="mt-14 grid gap-8 lg:grid-cols-3 lg:gap-6">
        {STEPS.map((step, index) => {
          const { mock: Mock, tone } = STEP_VISUALS[index];
          return (
            <li key={step.title} className="flex flex-col">
              <div
                className="relative aspect-[4/5] overflow-hidden rounded-3xl sm:aspect-[4/3] lg:aspect-[4/5]"
                style={gradientStyle(tone)}
              >
                <Mock />
              </div>
              <div className="mt-6 flex items-center gap-3">
                <span className="flex size-10 shrink-0 items-center justify-center rounded-full bg-neutral-900 text-base font-medium text-white">
                  {index + 1}
                </span>
                <h3 className="text-2xl font-medium text-neutral-900">
                  {step.title}
                </h3>
              </div>
              <p className="mt-3 text-lg leading-relaxed text-neutral-600">
                {step.description}
              </p>
            </li>
          );
        })}
      </ol>
    </section>
  );
}

// 3. Screen recording ---------------------------------------------------------

function DemoVideo() {
  if (!DEMO_VIDEO) return null;
  return (
    <section id="demo" className="scroll-mt-20 bg-black">
      <div className={cn(container, "py-16 lg:py-24")}>
        <p className="text-lg font-medium text-white/60">30-second demo</p>
        <h2 className="mt-3 max-w-4xl text-4xl leading-[1.1] font-medium tracking-tight text-white sm:text-6xl">
          One lead, from booking page to booked project
        </h2>
        <video
          className="mt-12 aspect-video w-full rounded-3xl bg-neutral-900"
          src={DEMO_VIDEO.src}
          poster={DEMO_VIDEO.poster}
          controls
          muted
          playsInline
          preload="none"
        >
          <track kind="captions" />
        </video>
      </div>
    </section>
  );
}

// 4. Proof --------------------------------------------------------------------

async function Proof() {
  const proof = await getStudioProof();
  const stats = [
    proof.photographers >= PROOF_MIN.photographers
      ? {
          value: formatProofNumber(proof.photographers),
          label: "photographers on Photographers4U",
        }
      : null,
    proof.leads >= PROOF_MIN.leads
      ? {
          value: formatProofNumber(proof.leads),
          label: "client enquiries captured in P4U Studio",
        }
      : null,
  ].filter((stat) => stat !== null);
  const testimonials = TESTIMONIALS.length >= 3 ? TESTIMONIALS.slice(0, 3) : [];

  if (stats.length === 0 && testimonials.length === 0) return null;

  return (
    <section
      id="proof"
      className={cn(container, "scroll-mt-20 py-16 lg:py-24")}
    >
      <SectionHeading
        eyebrow="In numbers"
        title="Built with photographers across India"
      />
      {stats.length > 0 ? (
        <dl className="mt-12 grid gap-5 sm:grid-cols-2">
          {stats.map((stat) => (
            <div
              key={stat.label}
              className="rounded-3xl bg-[#f1f4f2] p-8 sm:p-10"
            >
              <dt className="sr-only">{stat.label}</dt>
              <dd>
                <span className="block text-6xl font-medium tracking-tight text-neutral-900 tabular-nums">
                  {stat.value}
                </span>
                <span className="mt-3 block text-lg text-neutral-600">
                  {stat.label}
                </span>
              </dd>
            </div>
          ))}
        </dl>
      ) : null}
      {testimonials.length > 0 ? (
        <ul className="mt-5 grid gap-5 lg:grid-cols-3">
          {testimonials.map((item) => (
            <li
              key={item.instagram}
              className="flex flex-col rounded-3xl bg-[#f1f4f2] p-8"
            >
              <blockquote className="flex-1 text-xl leading-relaxed text-neutral-900">
                “{item.quote}”
              </blockquote>
              <div className="mt-8 flex items-center gap-3">
                {item.photo ? (
                  <Image
                    src={item.photo}
                    alt=""
                    width={48}
                    height={48}
                    className="size-12 rounded-full object-cover"
                  />
                ) : null}
                <div className="min-w-0">
                  <p className="font-medium text-neutral-900">
                    {item.name} · {item.studio}
                  </p>
                  <a
                    href={`https://instagram.com/${item.instagram}`}
                    target="_blank"
                    rel="noopener noreferrer"
                    className="text-neutral-500 hover:text-neutral-900"
                  >
                    @{item.instagram} · {item.city}
                  </a>
                </div>
              </div>
            </li>
          ))}
        </ul>
      ) : null}
    </section>
  );
}

// 5. Pricing, FAQ and WhatsApp ------------------------------------------------

async function Pricing() {
  const plans = await getPublicStudioPlans();
  return (
    <section
      id="pricing"
      className={cn(container, "scroll-mt-20 py-16 lg:py-24")}
    >
      <SectionHeading
        eyebrow="Pricing"
        title="Simple pricing"
        lead="Start with your booking page, then run the whole studio from the same place."
      />
      <div className="mt-12 space-y-5">
        <StudioPlanGrid
          plans={plans}
          startHref={START_HREF}
          demoHref={DEMO_HREF}
        />
        <StudioPlanIncludes
          items={PLAN_INCLUDES}
          link={{ label: "Compare plans in detail", href: "/pricing" }}
        />
      </div>
    </section>
  );
}

function Faq() {
  return (
    <section id="faq" className={cn(container, "scroll-mt-20 py-16 lg:py-24")}>
      <div className="grid gap-12 lg:grid-cols-[1fr_1.4fr] lg:gap-20">
        <div>
          <SectionHeading eyebrow="FAQ" title="Questions photographers ask" />
          <p className="mt-6 max-w-md text-lg leading-relaxed text-neutral-600">
            Anything else? Message our team on WhatsApp, in Hindi, Marathi or
            English.
          </p>
          <a
            href={whatsAppChatUrl("photographer")}
            target="_blank"
            rel="noopener noreferrer"
            className="mt-8 inline-flex h-14 items-center gap-3 rounded-full bg-[#25D366] px-7 text-lg font-medium text-white transition hover:bg-[#1ebe5b]"
          >
            <WhatsAppGlyph className="size-6" />
            Chat with us on WhatsApp
          </a>
        </div>
        <div className="divide-y divide-neutral-200 border-y border-neutral-200">
          {FAQS.map((faq) => (
            <details key={faq.question} className="group py-6">
              <summary className="flex cursor-pointer list-none items-center justify-between gap-6 text-xl font-medium text-neutral-900 sm:text-2xl [&::-webkit-details-marker]:hidden">
                {faq.question}
                <Plus className="size-6 shrink-0 text-neutral-500 transition group-open:rotate-45" />
              </summary>
              <p className="mt-4 max-w-2xl text-lg leading-relaxed text-neutral-600">
                {faq.answer}
              </p>
            </details>
          ))}
        </div>
      </div>
    </section>
  );
}

function FinalCta() {
  return (
    <section className={cn(container, "pt-8 pb-20 lg:pb-32")}>
      <div
        className="relative overflow-hidden rounded-[32px] px-6 py-16 sm:px-16 sm:py-24"
        style={gradientStyle("lagoon")}
      >
        <div className={cn("absolute inset-0", STUDIO_STRIPES)} aria-hidden />
        <div className="relative">
          <MarketingHeading className="max-w-3xl">
            Put a booking page in your bio today.
          </MarketingHeading>
          <StartCta className="mt-10" />
        </div>
      </div>
    </section>
  );
}

export default function P4UStudioLandingPage() {
  return (
    <div className={cn(marketingFont, "bg-white")}>
      <LandingNav />
      <main>
        <Hero />
        <Steps />
        <DemoVideo />
        <Proof />
        <Pricing />
        <Faq />
        <FinalCta />
      </main>
      <Footer />
    </div>
  );
}
