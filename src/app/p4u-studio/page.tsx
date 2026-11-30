import { ArrowRight } from "lucide-react";
import type { Metadata, Route } from "next";
import Link from "next/link";
import { Footer } from "@/components/footer";
import {
  container,
  gradientStyle,
  marketingFont,
  pillDark,
  STUDIO_STRIPES,
} from "@/components/marketing/marketing-ui";
import { siteConfig } from "@/config/site";
import { cn } from "@/lib/utils";
import {
  DEMO_HREF,
  FEATURE_CARDS,
  HOW_IT_WORKS_STEPS,
  START_HREF,
} from "./_components/content";
import { LandingNav } from "./_components/landing-nav";
import {
  DashboardMock,
  FEATURE_MOCKS,
  HeroClientPhoto,
  HeroDeliveredPhoto,
  HeroPostProductionTasks,
  HeroProjectApproved,
  HeroProjectShared,
  Photo,
  ProjectsTableMock,
} from "./_components/mockups";
import { WorkflowTabs } from "./_components/workflow-tabs";

const title = "P4U Studio – Photography CRM and studio management software";
const description =
  "Run your photography business from first enquiry to final delivery. Manage enquiries, quotes, crew schedules, post production and client payments in one connected workspace.";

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

function Hero() {
  return (
    <section className={cn(container, "py-16 lg:py-32")}>
      <div className="grid gap-14 lg:grid-cols-[1fr_1.05fr] lg:gap-20">
        <div className="flex flex-col justify-between gap-12">
          <h1 className="text-5xl leading-[1.08] font-medium tracking-tight text-neutral-900 sm:text-6xl xl:text-[80px]">
            Photography CRM and studio management software
          </h1>
          <div>
            <p className="max-w-2xl text-lg leading-relaxed text-neutral-600 sm:text-[22px]">
              {description}
            </p>
            <div className="mt-10 flex flex-wrap gap-3">
              <Link href={START_HREF as Route} className={pillDark}>
                Start for free
              </Link>
              <Link href={DEMO_HREF as Route} className={pillDark}>
                Book a demo
              </Link>
            </div>
          </div>
        </div>

        {/* Collage of product shots, bleeding off the right edge like the reference. */}
        <div className="grid h-140 grid-cols-[1fr_1.4fr] sm:grid-cols-[1fr_1.55fr_0.3fr] gap-5 overflow-hidden rounded-r-2xl sm:h-175">
          <div className="flex min-w-0 flex-col gap-5">
            <HeroClientPhoto />
            <HeroPostProductionTasks />
          </div>
          <div className="flex min-w-0 flex-col gap-5">
            <HeroProjectApproved />
            <HeroProjectShared />
            <HeroDeliveredPhoto />
          </div>
          <div className="hidden min-w-0 flex-col gap-5 sm:flex" aria-hidden>
            <Photo
              src="/hero-images/10024.jpg"
              alt=""
              sizes="120px"
              className="h-[28%] rounded-l-2xl"
            />
            <Photo
              src="/hero-images/10037.jpg"
              alt=""
              sizes="120px"
              className="h-[37%] rounded-l-2xl"
            />
            <Photo
              src="/hero-images/10025.jpg"
              alt=""
              sizes="120px"
              className="flex-1 rounded-l-2xl"
            />
          </div>
        </div>
      </div>
    </section>
  );
}

function OperatingSystem() {
  return (
    <section className={cn(container, "py-16 lg:py-24")}>
      <h2 className="max-w-5xl text-4xl leading-[1.1] font-medium tracking-tight text-neutral-900 sm:text-6xl">
        The operating system for photography studios
      </h2>
      <p className="mt-8 text-lg text-neutral-600 sm:text-2xl">
        Manage your entire photography business in one place.
      </p>
      <a href="#workflow" className={cn(pillDark, "mt-10")}>
        Explore studio management
      </a>

      <div className="mt-16 grid gap-4 lg:mt-24 lg:grid-cols-2">
        <div className="flex aspect-3/2 items-center justify-center rounded-2xl bg-[#f4f3ef] p-6 sm:p-16">
          <ProjectsTableMock className="size-full" />
        </div>
        <Photo
          src="/marketing/photographer-laptop.webp"
          alt="Photographer planning a shoot on her laptop with her camera beside her"
          sizes="(min-width: 1024px) 50vw, 100vw"
          className="aspect-3/2 rounded-2xl"
        />
      </div>
    </section>
  );
}

const BUILT_FOR_CARDS = [
  {
    title: "Start with one real shoot",
    body: "Record an enquiry, send the quote, assign the crew and track the delivery. Set up your studio around the work you already do.",
    cta: "Start for free",
    href: START_HREF,
  },
  {
    title: "Bring your whole team",
    body: "Invite photographers, videographers and editors so everyone works from the same projects, schedule and post production board.",
    cta: "Request a workflow demo",
    href: DEMO_HREF,
  },
  {
    title: "Get help when you need it",
    body: "Contact the team for onboarding, product questions and support. We are based in Pune and work with photographers across India.",
    cta: "Contact the P4U team",
    href: "/contact",
  },
] as const;

function BuiltFor() {
  return (
    <section className="mx-auto w-full max-w-350 px-4 py-16 sm:px-8 lg:py-24">
      <h2 className="text-4xl leading-tight font-medium tracking-tight text-neutral-900 sm:text-5xl">
        Built for photography businesses across India
      </h2>
      <p className="mt-8 max-w-6xl text-lg leading-relaxed text-neutral-800 sm:text-2xl">
        P4U Studio works for a solo photographer or a full studio team. Every
        enquiry, booking and delivery lives in one shared record, connected to
        your Photographers4U profile.
      </p>
      <div className="mt-10 grid gap-5 lg:grid-cols-3">
        {BUILT_FOR_CARDS.map((card) => (
          <div
            key={card.title}
            className="flex flex-col rounded-3xl bg-[#f1f4f2] p-8 sm:p-10"
          >
            <h3 className="text-2xl leading-snug font-medium text-neutral-900 sm:text-3xl">
              {card.title}
            </h3>
            <p className="mt-6 flex-1 text-lg leading-relaxed text-neutral-800 sm:text-xl">
              {card.body}
            </p>
            <Link
              href={card.href as Route}
              className="mt-8 inline-flex items-center gap-2 text-lg text-neutral-900 hover:underline sm:text-xl"
            >
              {card.cta}
              <ArrowRight className="size-5" />
            </Link>
          </div>
        ))}
      </div>
    </section>
  );
}

function Workflow() {
  return (
    <section
      id="workflow"
      className="relative scroll-mt-20 overflow-hidden"
      style={gradientStyle("sunrise")}
    >
      <div className={cn("absolute inset-0", STUDIO_STRIPES)} aria-hidden />
      <div className="relative mx-auto w-full max-w-375 px-4 py-20 sm:px-8 lg:py-36">
        <WorkflowTabs />
      </div>
    </section>
  );
}

function Features() {
  const card = (feature: (typeof FEATURE_CARDS)[number]) => {
    const Mock = FEATURE_MOCKS[feature.title];
    return (
      <div
        key={feature.title}
        className="flex flex-col bg-[#f4f3ef] p-6 sm:p-8"
      >
        <Mock className="aspect-4/3" />
        <div className="mt-8 flex items-center gap-3">
          <feature.icon className="size-6 text-neutral-900" strokeWidth={1.5} />
          <h3 className="text-2xl font-medium text-neutral-900 sm:text-3xl">
            {feature.title}
          </h3>
        </div>
        <p className="mt-4 flex-1 text-lg leading-relaxed text-neutral-600">
          {feature.description}
        </p>
        <Link
          href={START_HREF as Route}
          className={cn(pillDark, "mt-8 h-14 self-start px-8 sm:h-16")}
        >
          Try it free
        </Link>
      </div>
    );
  };

  return (
    <section id="features" className="scroll-mt-20 bg-black">
      <div className="mx-auto w-full max-w-[1600px] px-4 py-20 sm:px-8 lg:px-24 lg:py-32">
        <h2 className="max-w-4xl text-4xl leading-tight font-medium tracking-tight text-white sm:text-6xl">
          Everything around the shoot, handled
        </h2>
        <p className="mt-6 max-w-3xl text-lg text-white/60 sm:text-2xl">
          The tools a photography business needs before, during and after the
          event, all inside P4U Studio.
        </p>
        <div className="mt-14 grid gap-8 md:grid-cols-2 lg:grid-cols-3">
          {FEATURE_CARDS.map(card)}
        </div>
      </div>
    </section>
  );
}

function HowItWorks() {
  return (
    <section
      id="how-it-works"
      className={cn(container, "scroll-mt-20 py-20 lg:py-32")}
    >
      <h2 className="max-w-4xl text-4xl leading-tight font-medium tracking-tight text-neutral-900 sm:text-6xl">
        From first enquiry to final delivery
      </h2>
      <ol className="mt-14 grid gap-5 md:grid-cols-2 lg:grid-cols-4">
        {HOW_IT_WORKS_STEPS.map((step, index) => (
          <li key={step.title} className="rounded-3xl bg-[#f1f4f2] p-8">
            <span className="flex size-12 items-center justify-center rounded-full bg-neutral-900 text-lg font-medium text-white">
              {index + 1}
            </span>
            <h3 className="mt-8 text-2xl font-medium text-neutral-900">
              {step.title}
            </h3>
            <p className="mt-3 text-lg leading-relaxed text-neutral-600">
              {step.description}
            </p>
          </li>
        ))}
      </ol>
    </section>
  );
}

function FinalCta() {
  return (
    <section className={cn(container, "pb-20 lg:pb-32")}>
      <div
        className={cn(
          "relative overflow-hidden rounded-[32px] px-6 py-16 sm:px-16 sm:py-24",
        )}
        style={gradientStyle("lagoon")}
      >
        <div className={cn("absolute inset-0", STUDIO_STRIPES)} aria-hidden />
        <div className="relative grid items-center gap-12 lg:grid-cols-[1fr_1fr]">
          <div>
            <h2 className="text-4xl leading-tight font-medium tracking-tight text-neutral-900 sm:text-6xl">
              The smart way to grow your photography business.
            </h2>
            <div className="mt-10 flex flex-wrap gap-3">
              <Link href={START_HREF as Route} className={pillDark}>
                Start for free
              </Link>
              <Link
                href={DEMO_HREF as Route}
                className="inline-flex h-14 items-center justify-center rounded-full bg-white px-8 text-lg font-medium text-neutral-900 transition hover:bg-neutral-100 sm:h-16"
              >
                Book a demo
              </Link>
            </div>
          </div>
          <DashboardMock className="aspect-16/10" />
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
        <OperatingSystem />
        <BuiltFor />
        <Workflow />
        <Features />
        <HowItWorks />
        <FinalCta />
      </main>
      <Footer />
    </div>
  );
}
