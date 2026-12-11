import { Check } from "lucide-react";
import type { Route } from "next";
import Link from "next/link";
import { pillDark, pillLight } from "@/components/marketing/marketing-ui";
import { formatInr } from "@/lib/studio";
import { cn } from "@/lib/utils";
import type { PublicStudioPlan } from "@/server/services/studio-pricing";

/**
 * P4U Studio plan cards, shared by /pricing and the pricing section of
 * /p4u-studio so both always show the same plans and prices.
 */

const INTERVAL_LABEL: Record<string, string> = {
  month: "per month",
  year: "per year",
};

function PlanCard({
  plan,
  featured,
  startHref,
}: {
  plan: PublicStudioPlan;
  featured: boolean;
  startHref: string;
}) {
  return (
    <div
      className={cn(
        "flex flex-col rounded-3xl p-8 sm:p-10",
        featured ? "bg-neutral-900 text-white" : "bg-[#f1f4f2]",
      )}
    >
      <h3 className="text-2xl font-medium sm:text-3xl">{plan.name}</h3>
      {plan.description ? (
        <p
          className={cn(
            "mt-3 text-lg leading-relaxed",
            featured ? "text-white/70" : "text-neutral-600",
          )}
        >
          {plan.description}
        </p>
      ) : null}
      <p className="mt-auto flex items-baseline gap-2 pt-8">
        <span className="text-5xl font-medium tracking-tight">
          {formatInr(plan.price)}
        </span>
        <span className={featured ? "text-white/60" : "text-neutral-500"}>
          {INTERVAL_LABEL[plan.interval] ?? `per ${plan.interval}`}
        </span>
      </p>
      <p
        className={cn(
          "mt-2 min-h-6 text-base",
          featured ? "text-white/60" : "text-neutral-500",
        )}
      >
        {plan.trialDays ? `Free for the first ${plan.trialDays} days` : null}
      </p>
      <Link
        href={startHref as Route}
        className={cn(featured ? pillLight : pillDark, "mt-8 h-14 sm:h-14")}
      >
        {plan.trialDays ? "Start free trial" : "Get started"}
      </Link>
    </div>
  );
}

/** Shown when no plan is active yet, so the section never lists nothing. */
function FreeCard({
  startHref,
  demoHref,
}: {
  startHref: string;
  demoHref: string;
}) {
  return (
    <div className="flex flex-col rounded-3xl bg-neutral-900 p-8 text-white sm:p-10">
      <h3 className="text-2xl font-medium sm:text-3xl">Start for free</h3>
      <p className="mt-3 max-w-2xl text-lg leading-relaxed text-white/70">
        Set up your studio and run your enquiries, projects, crew and deliveries
        in P4U Studio at no cost. Running a larger team? Talk to us about what
        you need.
      </p>
      <p className="mt-8 text-5xl font-medium tracking-tight">{formatInr(0)}</p>
      <div className="mt-10 flex flex-wrap gap-3">
        <Link
          href={startHref as Route}
          className={cn(pillLight, "h-14 sm:h-14")}
        >
          Start for free
        </Link>
        <Link
          href={demoHref as Route}
          className="inline-flex h-14 items-center justify-center rounded-full px-8 text-lg font-medium text-white ring-1 ring-white/30 transition hover:bg-white/10"
        >
          Book a demo
        </Link>
      </div>
    </div>
  );
}

export function StudioPlanGrid({
  plans,
  startHref,
  demoHref,
}: {
  plans: PublicStudioPlan[];
  startHref: string;
  demoHref: string;
}) {
  if (plans.length === 0) {
    return <FreeCard startHref={startHref} demoHref={demoHref} />;
  }

  // Highlight the middle plan when there are three, else the first.
  const featuredIndex = plans.length === 3 ? 1 : 0;

  return (
    <div>
      <div
        className={cn(
          "grid gap-5",
          plans.length === 2 && "md:grid-cols-2",
          plans.length >= 3 && "md:grid-cols-2 lg:grid-cols-3",
        )}
      >
        {plans.map((plan, index) => (
          <PlanCard
            key={plan.slug}
            plan={plan}
            featured={index === featuredIndex}
            startHref={startHref}
          />
        ))}
      </div>
      <p className="mt-4 text-base text-neutral-500">
        Prices in Indian rupees. GST invoice with every payment.
      </p>
    </div>
  );
}

/** What P4U Studio does, as a checklist laid out under the plans. */
export function StudioPlanIncludes({
  items,
  link,
}: {
  items: string[];
  link?: { label: string; href: string };
}) {
  return (
    <div className="rounded-3xl bg-[#f1f4f2] p-8 sm:p-10">
      <h3 className="text-2xl font-medium text-neutral-900 sm:text-3xl">
        What you get in P4U Studio
      </h3>
      <ul className="mt-8 grid gap-x-8 gap-y-4 sm:grid-cols-2 lg:grid-cols-3">
        {items.map((item) => (
          <li
            key={item}
            className="flex items-start gap-3 text-lg text-neutral-800"
          >
            <Check className="mt-1 size-5 shrink-0 text-neutral-900" />
            {item}
          </li>
        ))}
      </ul>
      {link ? (
        <Link
          href={link.href as Route}
          className="mt-8 inline-block text-lg text-neutral-900 underline underline-offset-4"
        >
          {link.label}
        </Link>
      ) : null}
    </div>
  );
}
