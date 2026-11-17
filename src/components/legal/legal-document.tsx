import type { ReactNode } from "react";
import {
  CtaPanel,
  container,
  type GradientTone,
  MarketingHeading,
  MarketingLead,
  marketingFont,
} from "@/components/marketing/marketing-ui";
import { siteConfig } from "@/config/site";
import { cn } from "@/lib/utils";

export type LegalTocItem = { id: string; title: string };

/**
 * Page shell for legal documents (Terms, Privacy), in the same style as the
 * P4U Studio landing page: big heading, a sticky contents list, readable
 * sections and a closing contact panel.
 */
export function LegalDocument({
  title,
  summary,
  meta,
  toc,
  ctaTone,
  children,
}: {
  title: string;
  summary: ReactNode;
  /** Short facts under the heading, e.g. "Effective April 7, 2026". */
  meta: string[];
  toc: LegalTocItem[];
  /** Gradient for the closing contact panel; each legal page has its own. */
  ctaTone: GradientTone;
  children: ReactNode;
}) {
  return (
    <main className={cn(marketingFont, "bg-white")}>
      <section className={cn(container, "py-16 lg:py-28")}>
        <MarketingHeading as="h1">{title}</MarketingHeading>
        <MarketingLead className="mt-10">{summary}</MarketingLead>
        <div className="mt-10 flex flex-wrap gap-3">
          {meta.map((item) => (
            <span
              key={item}
              className="rounded-full bg-[#f1f4f2] px-5 py-2.5 text-base text-neutral-700"
            >
              {item}
            </span>
          ))}
          <a
            href={`mailto:${siteConfig.contact.support}`}
            className="rounded-full bg-[#f1f4f2] px-5 py-2.5 text-base text-neutral-900 underline-offset-4 hover:underline"
          >
            {siteConfig.contact.support}
          </a>
        </div>
      </section>

      <div
        className={cn(
          container,
          "grid gap-12 border-t border-neutral-200 pt-12 lg:grid-cols-[300px_minmax(0,1fr)] lg:gap-20 lg:pt-20",
        )}
      >
        <nav
          aria-label="Contents"
          className="lg:sticky lg:top-24 lg:self-start"
        >
          <div className="rounded-3xl bg-[#f1f4f2] p-6 sm:p-8">
            <p className="text-base text-neutral-500">Contents</p>
            <ol className="mt-4 space-y-3">
              {toc.map((item) => (
                <li key={item.id}>
                  <a
                    href={`#${item.id}`}
                    className="text-base leading-snug text-neutral-900 hover:text-neutral-500"
                  >
                    {item.title}
                  </a>
                </li>
              ))}
            </ol>
          </div>
        </nav>

        <div className="max-w-3xl">{children}</div>
      </div>

      <CtaPanel
        tone={ctaTone}
        title="Questions about this policy?"
        lead="Write to us and the team will get back to you, usually within 24 hours."
        actions={[
          { label: "Email us", href: `mailto:${siteConfig.contact.support}` },
          { label: "Contact page", href: "/contact", variant: "light" },
        ]}
      />
    </main>
  );
}

export function LegalSection({
  id,
  title,
  summary,
  children,
}: {
  id: string;
  title: string;
  /** Optional one-line plain-language summary shown under the title. */
  summary?: string;
  children: ReactNode;
}) {
  return (
    <section
      id={id}
      className="scroll-mt-28 border-b border-neutral-200 py-12 first:pt-0 last:border-0"
    >
      <h2 className="text-3xl leading-tight font-medium tracking-tight text-neutral-900 sm:text-4xl">
        {title}
      </h2>
      {summary ? (
        <p className="mt-4 text-lg text-neutral-500 sm:text-xl">{summary}</p>
      ) : null}
      <div className="mt-6 space-y-5 text-lg leading-relaxed text-neutral-700 [&_a]:text-neutral-900 [&_a]:underline [&_a]:underline-offset-4 [&_li]:pl-1 [&_strong]:font-medium [&_strong]:text-neutral-900 [&_ul]:list-disc [&_ul]:space-y-3 [&_ul]:pl-6 [&_ul]:marker:text-neutral-400">
        {children}
      </div>
    </section>
  );
}
