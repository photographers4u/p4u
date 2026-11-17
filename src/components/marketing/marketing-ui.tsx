import { ArrowRight, ImageIcon, type LucideIcon } from "lucide-react";
import type { Route } from "next";
import Link from "next/link";
import type { CSSProperties, ReactNode } from "react";
import { inter } from "@/lib/fonts";
import { cn } from "@/lib/utils";

/**
 * Shared building blocks for marketing pages (P4U Studio landing, About,
 * Contact, Join us, Become a photographer) so they share one visual style:
 * Inter, large medium-weight headings, dark pill buttons, soft cards and the
 * mesh gradient panels.
 */

export const marketingFont = inter.className;

export const container = "mx-auto w-full max-w-[1680px] px-4 sm:px-8 lg:px-24";

export const pillDark =
  "inline-flex h-14 items-center justify-center rounded-full bg-neutral-900 px-8 text-lg font-medium text-white transition hover:bg-neutral-700 sm:h-16";

export const pillLight =
  "inline-flex h-14 items-center justify-center rounded-full bg-white px-8 text-lg font-medium text-neutral-900 ring-1 ring-neutral-200 transition hover:bg-neutral-100 sm:h-16";

/**
 * Apple-style mesh gradients: soft radial colour blobs over a pale base, light
 * enough for dark text. Each page and section uses its own tone.
 */
export const GRADIENTS = {
  /** Peach, coral and pink. P4U Studio workflow section. */
  sunrise:
    "radial-gradient(at 10% 15%, #ffa47a 0px, transparent 50%), radial-gradient(at 85% 5%, #ff8fb1 0px, transparent 45%), radial-gradient(at 55% 85%, #ffd08a 0px, transparent 55%), linear-gradient(180deg,#ffe4d6 0%,#fff3ec 100%)",
  /** Teal, aqua and mint. P4U Studio closing panel. */
  lagoon:
    "radial-gradient(at 15% 20%, #5fd4c4 0px, transparent 50%), radial-gradient(at 90% 10%, #7cc8f2 0px, transparent 45%), radial-gradient(at 60% 95%, #b6f0c8 0px, transparent 55%), linear-gradient(180deg,#d9f5f1 0%,#f0fbf9 100%)",
  /** Lemon, lime and apricot. P4U Studio menu card. */
  citrus:
    "radial-gradient(at 10% 10%, #ffe066 0px, transparent 50%), radial-gradient(at 90% 30%, #c6ec7a 0px, transparent 45%), radial-gradient(at 40% 100%, #ffc58a 0px, transparent 55%), linear-gradient(180deg,#fdf6d3 0%,#fffbea 100%)",
  /** Green, teal and sky. About us. */
  aurora:
    "radial-gradient(at 10% 10%, #7fe0b0 0px, transparent 50%), radial-gradient(at 85% 15%, #6ec3e8 0px, transparent 45%), radial-gradient(at 60% 95%, #c3ef9e 0px, transparent 50%), linear-gradient(180deg,#ddf3ea 0%,#f2faf7 100%)",
  /** Rose, pink and peach. Join us stats. */
  blossom:
    "radial-gradient(at 15% 10%, #ff9ec0 0px, transparent 50%), radial-gradient(at 90% 20%, #ffb4a2 0px, transparent 45%), radial-gradient(at 50% 100%, #ffd6e5 0px, transparent 55%), linear-gradient(180deg,#fde2ea 0%,#fff3f6 100%)",
  /** Orange, amber and honey. Join us closing panel. */
  mango:
    "radial-gradient(at 10% 15%, #ffb04d 0px, transparent 50%), radial-gradient(at 85% 5%, #ff8a5c 0px, transparent 45%), radial-gradient(at 60% 95%, #ffe08a 0px, transparent 55%), linear-gradient(180deg,#ffe9cc 0%,#fff6ea 100%)",
  /** Mint, sage and seafoam. Contact. */
  mint: "radial-gradient(at 15% 15%, #9fe6bd 0px, transparent 50%), radial-gradient(at 85% 10%, #c4e8a5 0px, transparent 45%), radial-gradient(at 55% 95%, #8ad9d2 0px, transparent 55%), linear-gradient(180deg,#e2f6e9 0%,#f4fbf6 100%)",
  /** Coral, magenta and periwinkle. Become a photographer. */
  dusk: "radial-gradient(at 10% 10%, #ff9a8b 0px, transparent 50%), radial-gradient(at 90% 15%, #f59ad9 0px, transparent 45%), radial-gradient(at 50% 100%, #a9b8ff 0px, transparent 55%), linear-gradient(180deg,#fde3e1 0%,#fdf2f0 100%)",
  /** Cyan, ice and pale yellow. Terms of service. */
  sky: "radial-gradient(at 15% 10%, #7fd3f5 0px, transparent 50%), radial-gradient(at 85% 20%, #a8e6ef 0px, transparent 45%), radial-gradient(at 60% 100%, #fff1a8 0px, transparent 50%), linear-gradient(180deg,#dcf2fb 0%,#f2fafd 100%)",
  /** Silver, ice blue and blush. Privacy policy. */
  mist: "radial-gradient(at 10% 10%, #c9d6e6 0px, transparent 50%), radial-gradient(at 90% 15%, #bfe3ec 0px, transparent 45%), radial-gradient(at 50% 100%, #f4d6d9 0px, transparent 55%), linear-gradient(180deg,#e8ecf1 0%,#f6f7f9 100%)",
  /** Sand, gold and blush. Home page join section. */
  champagne:
    "radial-gradient(at 15% 10%, #ecd3a4 0px, transparent 50%), radial-gradient(at 85% 20%, #f2c4b4 0px, transparent 45%), radial-gradient(at 55% 100%, #e8e0c6 0px, transparent 55%), linear-gradient(180deg,#f3ebdf 0%,#faf7f2 100%)",
} as const;

export type GradientTone = keyof typeof GRADIENTS;

/** Inline style for a mesh gradient (too long for a Tailwind class). */
export function gradientStyle(tone: GradientTone): CSSProperties {
  return { backgroundImage: GRADIENTS[tone] };
}

/** Faint vertical bands layered over the gradient. */
export const STUDIO_STRIPES =
  "bg-[repeating-linear-gradient(90deg,rgba(255,255,255,0.08)_0,rgba(255,255,255,0.08)_16.66%,rgba(255,255,255,0)_16.66%,rgba(255,255,255,0)_33.33%)]";

export const softCard = "rounded-3xl bg-[#f1f4f2] p-8 sm:p-10";

export function MarketingHeading({
  as: Tag = "h2",
  className,
  children,
}: {
  as?: "h1" | "h2";
  className?: string;
  children: ReactNode;
}) {
  return (
    <Tag
      className={cn(
        "font-medium tracking-tight text-balance text-neutral-900",
        Tag === "h1"
          ? "text-5xl leading-[1.08] sm:text-6xl xl:text-[80px]"
          : "text-4xl leading-[1.1] sm:text-6xl",
        className,
      )}
    >
      {children}
    </Tag>
  );
}

export function MarketingLead({
  className,
  children,
}: {
  className?: string;
  children: ReactNode;
}) {
  return (
    <p
      className={cn(
        "max-w-3xl text-lg leading-relaxed text-neutral-600 sm:text-[22px]",
        className,
      )}
    >
      {children}
    </p>
  );
}

/** Soft card with a title, body and optional arrow link. */
export function InfoCard({
  icon: Icon,
  title,
  children,
  link,
  className,
}: {
  icon?: LucideIcon;
  title: string;
  children: ReactNode;
  link?: { label: string; href: string };
  className?: string;
}) {
  return (
    <div className={cn(softCard, "flex flex-col", className)}>
      {Icon ? (
        <Icon className="mb-6 size-8 text-neutral-900" strokeWidth={1.5} />
      ) : null}
      <h3 className="text-2xl leading-snug font-medium text-neutral-900 sm:text-3xl">
        {title}
      </h3>
      <div className="mt-5 flex-1 text-lg leading-relaxed text-neutral-700 sm:text-xl">
        {children}
      </div>
      {link ? (
        <ArrowLink href={link.href} className="mt-8">
          {link.label}
        </ArrowLink>
      ) : null}
    </div>
  );
}

export function ArrowLink({
  href,
  className,
  children,
}: {
  href: string;
  className?: string;
  children: ReactNode;
}) {
  const classes = cn(
    "inline-flex items-center gap-2 text-lg text-neutral-900 hover:underline sm:text-xl",
    className,
  );
  const content = (
    <>
      {children}
      <ArrowRight className="size-5" />
    </>
  );
  // mailto:/tel: links aren't app routes.
  return href.startsWith("/") ? (
    <Link href={href as Route} className={classes}>
      {content}
    </Link>
  ) : (
    <a href={href} className={classes}>
      {content}
    </a>
  );
}

/** Black band of dark feature cards. */
export function DarkFeatureSection({
  title,
  lead,
  items,
}: {
  title: string;
  lead?: string;
  items: { icon: LucideIcon; title: string; description: string }[];
}) {
  return (
    <section className="bg-black">
      <div className={cn(container, "py-20 lg:py-32")}>
        <MarketingHeading className="max-w-4xl text-white">
          {title}
        </MarketingHeading>
        {lead ? (
          <p className="mt-6 max-w-3xl text-lg text-white/60 sm:text-2xl">
            {lead}
          </p>
        ) : null}
        <div className="mt-14 grid gap-8 md:grid-cols-2 lg:grid-cols-3">
          {items.map((item) => (
            <div key={item.title} className="bg-[#f4f3ef] p-8 sm:p-10">
              <item.icon
                className="size-8 text-neutral-900"
                strokeWidth={1.5}
              />
              <h3 className="mt-8 text-2xl font-medium text-neutral-900 sm:text-3xl">
                {item.title}
              </h3>
              <p className="mt-4 text-lg leading-relaxed text-neutral-600">
                {item.description}
              </p>
            </div>
          ))}
        </div>
      </div>
    </section>
  );
}

/** Rounded mesh gradient panel, used for closing calls to action. */
export function GradientPanel({
  tone,
  className,
  children,
}: {
  tone: GradientTone;
  className?: string;
  children: ReactNode;
}) {
  return (
    <div
      className={cn("relative overflow-hidden rounded-[32px]", className)}
      style={gradientStyle(tone)}
    >
      <div className={cn("absolute inset-0", STUDIO_STRIPES)} aria-hidden />
      <div className="relative">{children}</div>
    </div>
  );
}

export function CtaPanel({
  tone,
  title,
  lead,
  actions,
}: {
  tone: GradientTone;
  title: string;
  lead?: string;
  actions: { label: string; href: string; variant?: "dark" | "light" }[];
}) {
  return (
    <section className={cn(container, "py-20 lg:py-32")}>
      <GradientPanel tone={tone} className="px-6 py-16 sm:px-16 sm:py-24">
        <MarketingHeading className="max-w-4xl">{title}</MarketingHeading>
        {lead ? (
          <p className="mt-6 max-w-2xl text-lg leading-relaxed text-neutral-800 sm:text-2xl">
            {lead}
          </p>
        ) : null}
        <div className="mt-10 flex flex-wrap gap-3">
          {actions.map((action) => (
            <Link
              key={action.label}
              href={action.href as Route}
              className={action.variant === "light" ? pillLight : pillDark}
            >
              {action.label}
            </Link>
          ))}
        </div>
      </GradientPanel>
    </section>
  );
}

/**
 * Empty box that marks where a photo or product screenshot will go. The label
 * describes the intended asset; pass an empty label for decorative boxes.
 */
export function Placeholder({
  label,
  className,
}: {
  label: string;
  className?: string;
}) {
  return (
    <div
      aria-hidden={label ? undefined : true}
      className={cn(
        "flex items-center justify-center rounded-2xl border border-dashed border-neutral-300 bg-neutral-100 p-4 text-center text-neutral-400",
        className,
      )}
    >
      {label ? (
        <span className="flex flex-col items-center gap-2 text-xs font-medium">
          <ImageIcon className="size-5" aria-hidden />
          {label}
        </span>
      ) : null}
    </div>
  );
}
