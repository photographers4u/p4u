import { ArrowUpRight, CornerDownRight } from "lucide-react";
import type * as React from "react";
import { deliveryMonogram, visibleDeliveryBlocks } from "@/lib/delivery";
import { inter, playfairDisplay } from "@/lib/fonts";
import { cn } from "@/lib/utils";
import type {
  DeliveryBlock,
  DeliveryDesign,
  DeliveryFont,
  DeliveryHeadingBlock,
  DeliveryLinkBlock,
  DeliveryTheme,
} from "@/zod/schema/studio-delivery";

/**
 * Renders a deliverables page in one of the three themes. Used as-is by the
 * public page, the editor's device preview and the theme picker, so what the
 * photographer previews is exactly what the client gets. Layout responds to
 * its container (`@container`), not the viewport, so it also works inside
 * the phone/desktop preview frames.
 */
export type DeliveryPageViewProps = {
  name: string;
  studioName: string;
  theme: DeliveryTheme;
  design: DeliveryDesign;
  blocks: DeliveryBlock[];
  className?: string;
};

const fontStacks: Record<DeliveryFont, string> = {
  sans: "var(--font-sans), ui-sans-serif, system-ui, sans-serif",
  serif: "var(--font-playfair-display), ui-serif, Georgia, serif",
  modern: "var(--font-inter), ui-sans-serif, system-ui, sans-serif",
};

export function DeliveryPageView(props: DeliveryPageViewProps) {
  const blocks = visibleDeliveryBlocks(props.blocks);
  const style = {
    fontFamily: fontStacks[props.design.font],
    "--dl-h": props.design.hue,
  } as React.CSSProperties;
  const className = cn(
    "@container relative min-h-full w-full",
    playfairDisplay.variable,
    inter.variable,
    props.className,
  );

  if (props.theme === "noir") {
    return (
      <div className={cn(className, "bg-neutral-950 text-white")} style={style}>
        <NoirTheme {...props} blocks={blocks} />
      </div>
    );
  }

  if (props.theme === "heirloom") {
    return (
      <div
        className={cn(className, "bg-[#f7f1e6] text-[#3b2f24]")}
        style={style}
      >
        <HeirloomTheme {...props} blocks={blocks} />
      </div>
    );
  }

  return (
    <div className={cn(className, "bg-white text-slate-950")} style={style}>
      <ClassicTheme {...props} blocks={blocks} />
    </div>
  );
}

function ExternalLink({
  block,
  className,
  style,
  children,
}: {
  block: DeliveryLinkBlock;
  className?: string;
  style?: React.CSSProperties;
  children: React.ReactNode;
}) {
  return (
    <a
      href={block.url}
      target="_blank"
      rel="noopener noreferrer"
      className={className}
      style={style}
    >
      {children}
    </a>
  );
}

function Footer({
  studioName,
  className,
}: {
  studioName: string;
  className?: string;
}) {
  return (
    <p
      className={cn(
        "pt-12 pb-10 text-center text-[11px] uppercase tracking-[0.25em]",
        className,
      )}
    >
      Delivered by {studioName}
    </p>
  );
}

// ---------------------------------------------------------------------------
// Classic: light, cover photo, logo, soft tinted link cards
// ---------------------------------------------------------------------------

function ClassicTheme({
  name,
  studioName,
  design,
  blocks,
}: DeliveryPageViewProps) {
  return (
    <>
      <div
        className="aspect-[16/10] w-full overflow-hidden @2xl:aspect-auto @2xl:h-80"
        style={{
          background:
            "linear-gradient(135deg, hsl(var(--dl-h) 35% 82%), hsl(var(--dl-h) 30% 62%))",
        }}
      >
        {design.coverUrl && (
          // biome-ignore lint/performance/noImgElement: user-uploaded cover on an external host
          <img
            src={design.coverUrl}
            alt=""
            className="size-full object-cover"
          />
        )}
      </div>

      <div className="mx-auto max-w-xl px-6">
        <div
          className="-mt-12 flex size-24 items-center justify-center overflow-hidden rounded-full text-xl font-semibold text-white ring-4 ring-white"
          style={{ background: "hsl(var(--dl-h) 25% 32%)" }}
        >
          {design.avatarUrl ? (
            // biome-ignore lint/performance/noImgElement: user-uploaded logo on an external host
            <img
              src={design.avatarUrl}
              alt=""
              className="size-full object-cover"
            />
          ) : (
            deliveryMonogram(name)
          )}
        </div>

        <h1 className="mt-4 text-3xl font-bold tracking-tight">{name}</h1>

        <div className="mt-6 space-y-4">
          {blocks.map((block) => (
            <ClassicBlock key={block.id} block={block} />
          ))}
        </div>

        <Footer studioName={studioName} className="text-slate-400" />
      </div>
    </>
  );
}

function ClassicHeading({ block }: { block: DeliveryHeadingBlock }) {
  if (block.level === 1) {
    return (
      <h2 className="pt-6 text-3xl font-bold tracking-tight">{block.text}</h2>
    );
  }
  if (block.level === 2) {
    return (
      <h2 className="pt-4 text-2xl font-bold tracking-tight">{block.text}</h2>
    );
  }
  return <h3 className="pt-2 text-lg font-semibold">{block.text}</h3>;
}

function ClassicBlock({ block }: { block: DeliveryBlock }) {
  switch (block.type) {
    case "heading":
      return <ClassicHeading block={block} />;
    case "text":
      return (
        <p className="whitespace-pre-line text-[15px] leading-7 text-slate-600">
          {block.text}
        </p>
      );
    case "divider":
      return <hr className="my-2 border-slate-200" />;
    case "link":
      return (
        <ExternalLink
          block={block}
          className="flex items-center gap-4 rounded-[22px] px-4 py-4 transition hover:brightness-[0.97]"
          style={{ background: "hsl(var(--dl-h) 50% 92%)" }}
        >
          <span
            className="flex size-11 shrink-0 items-center justify-center rounded-full bg-white text-xl shadow-xs"
            aria-hidden
          >
            {block.emoji ?? "🔗"}
          </span>
          <span className="min-w-0 flex-1">
            <span className="block truncate font-semibold">{block.label}</span>
            {block.description && (
              <span className="block truncate text-sm text-slate-600">
                {block.description}
              </span>
            )}
          </span>
          <span className="flex size-10 shrink-0 items-center justify-center rounded-full bg-white shadow-xs">
            <ArrowUpRight className="size-4" />
          </span>
        </ExternalLink>
      );
  }
}

// ---------------------------------------------------------------------------
// Noir: dark, photo full-bleed behind serif type and hairline link rows
// ---------------------------------------------------------------------------

function NoirTheme({
  name,
  studioName,
  design,
  blocks,
}: DeliveryPageViewProps) {
  return (
    <>
      <div className="pointer-events-none absolute inset-x-0 top-0 h-[44rem] overflow-hidden">
        {design.coverUrl ? (
          // biome-ignore lint/performance/noImgElement: user-uploaded cover on an external host
          <img
            src={design.coverUrl}
            alt=""
            className="size-full object-cover opacity-70"
          />
        ) : (
          <div
            className="size-full"
            style={{
              background:
                "radial-gradient(120% 80% at 70% 10%, hsl(var(--dl-h) 25% 30%), transparent 70%)",
            }}
          />
        )}
        <div className="absolute inset-0 bg-gradient-to-b from-black/40 via-black/60 to-neutral-950" />
      </div>

      <div className="relative mx-auto max-w-xl px-7">
        <div className="flex items-center justify-between pt-8 text-xs uppercase tracking-[0.2em] text-white/75">
          <span className="truncate">{studioName}</span>
          {design.avatarUrl && (
            // biome-ignore lint/performance/noImgElement: user-uploaded logo on an external host
            <img
              src={design.avatarUrl}
              alt=""
              className="size-9 rounded-full object-cover ring-1 ring-white/30"
            />
          )}
        </div>

        <h1 className="pt-56 text-5xl leading-tight italic">{name}</h1>

        <div className="mt-8 space-y-3">
          {blocks.map((block) => (
            <NoirBlock key={block.id} block={block} />
          ))}
        </div>

        <Footer studioName={studioName} className="text-white/45" />
      </div>
    </>
  );
}

function NoirBlock({ block }: { block: DeliveryBlock }) {
  switch (block.type) {
    case "heading":
      return (
        <h2
          className={cn(
            "pt-6",
            block.level === 1 && "text-4xl italic",
            block.level === 2 && "text-3xl",
            block.level === 3 && "text-xl",
          )}
          style={{ color: "hsl(var(--dl-h) 55% 84%)" }}
        >
          {block.text}
        </h2>
      );
    case "text":
      return (
        <p className="whitespace-pre-line leading-7 text-white/70">
          {block.text}
        </p>
      );
    case "divider":
      return <hr className="my-4 border-white/15" />;
    case "link":
      return (
        <ExternalLink
          block={block}
          className="group flex items-center gap-3 border-b border-white/25 py-3 transition hover:border-white/60"
        >
          {block.emoji && (
            <span className="text-lg" aria-hidden>
              {block.emoji}
            </span>
          )}
          <span className="min-w-0 flex-1">
            <span className="block truncate text-lg">{block.label}</span>
            {block.description && (
              <span className="block truncate text-sm text-white/55">
                {block.description}
              </span>
            )}
          </span>
          <CornerDownRight className="size-4 text-white/70 transition group-hover:translate-x-0.5" />
        </ExternalLink>
      );
  }
}

// ---------------------------------------------------------------------------
// Heirloom: cream, framed photo, monogram, centred editorial type
// ---------------------------------------------------------------------------

const heirloomAccent = "hsl(var(--dl-h) 45% 38%)";

function HeirloomTheme({
  name,
  studioName,
  design,
  blocks,
}: DeliveryPageViewProps) {
  return (
    <div className="mx-auto max-w-xl px-6 text-center">
      <p className="pt-6 text-xs" style={{ color: heirloomAccent }} aria-hidden>
        ◆
      </p>

      <div
        className="mx-auto mt-5 aspect-[4/5] w-[82%] max-w-sm overflow-hidden rounded-[28px] shadow-lg shadow-black/10"
        style={{
          background:
            "linear-gradient(160deg, hsl(var(--dl-h) 30% 80%), hsl(var(--dl-h) 25% 58%))",
        }}
      >
        {design.coverUrl && (
          // biome-ignore lint/performance/noImgElement: user-uploaded cover on an external host
          <img
            src={design.coverUrl}
            alt=""
            className="size-full object-cover"
          />
        )}
      </div>

      <div
        className="relative mx-auto -mt-14 flex size-28 items-center justify-center overflow-hidden rounded-full bg-[#fbf7ef] text-3xl shadow-md ring-1"
        style={{
          color: heirloomAccent,
          ["--tw-ring-color" as string]: "hsl(var(--dl-h) 40% 70% / 0.6)",
        }}
      >
        {design.avatarUrl ? (
          // biome-ignore lint/performance/noImgElement: user-uploaded logo on an external host
          <img
            src={design.avatarUrl}
            alt=""
            className="size-full object-cover"
          />
        ) : (
          deliveryMonogram(name)
        )}
      </div>

      <p
        className="mt-6 text-[11px] uppercase tracking-[0.3em]"
        style={{ color: heirloomAccent }}
      >
        {studioName}
      </p>
      <h1 className="mt-2 text-4xl leading-tight">{name}</h1>

      <div className="mt-8 space-y-4">
        {blocks.map((block) => (
          <HeirloomBlock key={block.id} block={block} />
        ))}
      </div>

      <Footer studioName={studioName} className="text-[#3b2f24]/45" />
    </div>
  );
}

function HeirloomBlock({ block }: { block: DeliveryBlock }) {
  switch (block.type) {
    case "heading":
      return (
        <h2
          className={cn(
            "pt-6",
            block.level === 1 && "text-3xl",
            block.level === 2 && "text-2xl",
            block.level === 3 &&
              "text-xs font-medium uppercase tracking-[0.3em]",
          )}
          style={block.level === 3 ? { color: heirloomAccent } : undefined}
        >
          {block.text}
        </h2>
      );
    case "text":
      return (
        <p className="whitespace-pre-line text-[17px] leading-8 italic text-[#3b2f24]/75">
          {block.text}
        </p>
      );
    case "divider":
      return (
        <p
          className="py-2 text-xs"
          style={{ color: heirloomAccent }}
          aria-hidden
        >
          — ◆ —
        </p>
      );
    case "link":
      return (
        <ExternalLink
          block={block}
          className="block rounded-full border bg-[#fbf7ef] px-6 py-3 transition hover:bg-white"
          style={{ borderColor: "hsl(var(--dl-h) 35% 70% / 0.55)" }}
        >
          <span className="block text-lg">
            {block.emoji && (
              <span className="mr-2" aria-hidden>
                {block.emoji}
              </span>
            )}
            {block.label}
          </span>
          {block.description && (
            <span className="block text-sm italic text-[#3b2f24]/60">
              {block.description}
            </span>
          )}
        </ExternalLink>
      );
  }
}
