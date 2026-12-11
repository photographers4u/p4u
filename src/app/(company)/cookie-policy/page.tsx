import type { Metadata } from "next";
import Link from "next/link";
import { CookieSettingsButton } from "@/components/analytics/cookie-banner";
import { LegalDocument, LegalSection } from "@/components/legal/legal-document";
import { siteConfig } from "@/config/site";
import { ANALYTICS_RETENTION_DAYS } from "@/lib/analytics/consent";

export const metadata: Metadata = {
  title: "Cookie Policy",
  description: `Which cookies ${siteConfig.name} uses, what our analytics records and how to turn it off.`,
};

const TOC = [
  { id: "what-are-cookies", title: "1. What cookies are" },
  { id: "cookies-we-use", title: "2. Cookies we use" },
  { id: "analytics", title: "3. What our analytics records" },
  { id: "location", title: "4. Location" },
  { id: "choices", title: "5. Your choices" },
  { id: "retention", title: "6. How long we keep it" },
  { id: "contact", title: "7. Contact" },
];

type CookieRow = {
  name: string;
  purpose: string;
  duration: string;
};

const ESSENTIAL: CookieRow[] = [
  {
    name: "better-auth.session_token (and other better-auth.* cookies)",
    purpose: "Keeps you signed in and protects your account.",
    duration: "7 days, renewed while you use the site",
  },
  {
    name: "p4u_consent",
    purpose: "Remembers whether you accepted or declined analytics.",
    duration: "12 months",
  },
  {
    name: "p4u_dl_<page>",
    purpose:
      "Remembers that you entered the password for a photographer's delivery page.",
    duration: "30 days",
  },
];

const FUNCTIONAL: CookieRow[] = [
  {
    name: "sidebar_state",
    purpose: "Remembers whether the dashboard sidebar is open or closed.",
    duration: "7 days",
  },
];

const ANALYTICS: CookieRow[] = [
  {
    name: "p4u_vid",
    purpose:
      "A random id for your browser, so repeat visits are counted as one visitor.",
    duration: "13 months",
  },
  {
    name: "p4u_sid",
    purpose:
      "A random id for your current visit. A visit ends after 30 minutes without activity.",
    duration: "30 minutes",
  },
  {
    name: "ph_<project key>_posthog",
    purpose:
      "PostHog: random ids for your browser and your current visit, so we can see how features are used.",
    duration: "12 months",
  },
];

function CookieTable({ rows }: { rows: CookieRow[] }) {
  return (
    <div className="overflow-x-auto rounded-2xl border border-neutral-200">
      <table className="w-full min-w-[560px] text-left text-base">
        <thead className="bg-[#f1f4f2] text-sm text-neutral-600">
          <tr>
            <th className="px-4 py-3 font-medium">Cookie</th>
            <th className="px-4 py-3 font-medium">Purpose</th>
            <th className="px-4 py-3 font-medium">Expires</th>
          </tr>
        </thead>
        <tbody>
          {rows.map((row) => (
            <tr key={row.name} className="border-t border-neutral-200">
              <td className="px-4 py-3 align-top font-mono text-sm text-neutral-900">
                {row.name}
              </td>
              <td className="px-4 py-3 align-top">{row.purpose}</td>
              <td className="px-4 py-3 align-top whitespace-nowrap">
                {row.duration}
              </td>
            </tr>
          ))}
        </tbody>
      </table>
    </div>
  );
}

export default function CookiePolicyPage() {
  const retentionMonths = Math.round(ANALYTICS_RETENTION_DAYS / 30.4);

  return (
    <LegalDocument
      title="Cookie policy"
      meta={["Last updated December 2026", "Version 1.1"]}
      toc={TOC}
      ctaTone="mist"
      summary={`${siteConfig.name} uses a small number of cookies: some to keep the site working, and some for analytics (our own, plus PostHog, an analytics service that works for us), so we can see which areas, devices, pages and features people use and improve the service. We don't use advertising cookies, and we never sell this data.`}
    >
      <LegalSection
        id="what-are-cookies"
        title="1. What cookies are"
        summary="Small text files a website stores in your browser."
      >
        <p>
          Cookies let a site remember things between pages and visits, such as
          that you are signed in. All of our cookies are set on{" "}
          {siteConfig.name}&apos;s own domain. Most are ours; the{" "}
          <code>ph_</code> cookie belongs to PostHog, the product analytics
          service we use (see <a href="#analytics">section 3</a>). No
          advertising networks set cookies on our site.
        </p>
      </LegalSection>

      <LegalSection
        id="cookies-we-use"
        title="2. Cookies we use"
        summary="Grouped by what they do."
      >
        <h3 className="text-xl font-medium text-neutral-900">
          Strictly necessary
        </h3>
        <p>
          Needed for the site to work. They can't be switched off here, but you
          can block them in your browser (signing in will then stop working).
        </p>
        <CookieTable rows={ESSENTIAL} />

        <h3 className="pt-4 text-xl font-medium text-neutral-900">
          Functional
        </h3>
        <CookieTable rows={FUNCTIONAL} />

        <h3 className="pt-4 text-xl font-medium text-neutral-900">Analytics</h3>
        <p>
          On by default. You can turn them off at any time (see{" "}
          <a href="#choices">Your choices</a>).
        </p>
        <CookieTable rows={ANALYTICS} />
        <p className="text-base text-neutral-500">
          We also keep a few short-lived values in your browser&apos;s session
          storage (for example, so a studio page visit is counted once). They
          are deleted when you close the tab. PostHog keeps a copy of its cookie
          in your browser&apos;s local storage.
        </p>
      </LegalSection>

      <LegalSection
        id="analytics"
        title="3. What our analytics records"
        summary="Our own analytics, stored in our own database, plus PostHog for how features are used. Nothing is shared with advertising companies."
      >
        <p>For each visit, we record:</p>
        <ul>
          <li>
            The pages you open, in order, and how long each one is on screen.
          </li>
          <li>
            Where the visit came from: the referring website (for example a
            search engine or social network) and any campaign tags in the link.
          </li>
          <li>
            Your approximate location: country, state and city, worked out from
            your IP address when the visit starts.{" "}
            <strong>We don&apos;t store your IP address.</strong>
          </li>
          <li>
            Your device: whether it is a phone, tablet or computer, its maker
            and model, its operating system and version, your browser and
            version, screen size, language and time zone. Apple doesn&apos;t
            share iPhone and iPad models with websites, so for those we estimate
            the model from the screen size.
          </li>
          <li>Your account, if you are signed in.</li>
        </ul>
        <p>
          We use this to understand where {siteConfig.name} is growing and where
          it isn&apos;t, which devices to support (for example, whether to build
          an iPhone app), and which pages need work. We may share{" "}
          <strong>aggregated</strong> figures, such as visits per city or the
          share of iPhone users, with partners and investors. Those figures
          never identify you.
        </p>
        <h3 className="pt-4 text-xl font-medium text-neutral-900">PostHog</h3>
        <p>
          We also use{" "}
          <a href="https://posthog.com" target="_blank" rel="noreferrer">
            PostHog
          </a>{" "}
          to see how features are used and to find bugs. It records:
        </p>
        <ul>
          <li>
            The pages you open and the actions you take, such as signing in,
            saving or contacting a photographer, sending an enquiry or replying
            to a quotation.
          </li>
          <li>
            How a page is used (scrolling, taps and clicks), which may be
            replayed to find problems. Text you type into forms is hidden.
          </li>
          <li>Errors the site runs into, so we can fix them.</li>
          <li>
            If you are signed in: your account id, name, email and account type.
            For photographers, also account and Studio events such as signing
            up, opening Studio, publishing a booking page and subscription
            changes, along with the studio&apos;s name, city and plan.
          </li>
        </ul>
        <p>
          PostHog stores this data in the United States and processes it only on
          our instructions. It doesn&apos;t sell it or use it for advertising.
        </p>
      </LegalSection>

      <LegalSection
        id="location"
        title="4. Location"
        summary="City-level by default. Your locality only if you choose to share it."
      >
        <p>
          The location from your IP address is approximate and usually only
          accurate to the city. Your exact location is never collected
          automatically.
        </p>
        <p>
          If you tap <strong>Use my location</strong> in the city filter and
          allow it in your browser, we use your position to find photographers
          in your city. We round it to about 1 km before doing anything with it,
          and turn it into a locality name (such as a neighbourhood) using{" "}
          <a
            href="https://nominatim.openstreetmap.org/"
            target="_blank"
            rel="noreferrer"
          >
            OpenStreetMap Nominatim
          </a>
          , which receives only the rounded point. Unless you have declined
          analytics, we save the locality with your visit. You can withdraw
          location access in your browser settings at any time.
        </p>
        <p className="text-base text-neutral-500">
          IP location data by{" "}
          <a href="https://db-ip.com" target="_blank" rel="noreferrer">
            DB-IP
          </a>
          , licensed under CC BY 4.0.
        </p>
      </LegalSection>

      <LegalSection
        id="choices"
        title="5. Your choices"
        summary="Turn analytics off whenever you like."
      >
        <p>
          Use <strong>Cookie settings</strong> (in the footer of every page, or
          the button below) and choose <strong>Decline analytics</strong>. We
          then remove the analytics cookies from your browser and delete the
          visits we recorded for it. PostHog stops recording and its cookie and
          local storage are cleared. After that we only count page views
          anonymously, with no cookie, location or device details.
        </p>
        <div>
          <CookieSettingsButton className="inline-flex h-11 cursor-pointer items-center rounded-full bg-neutral-900 px-6 text-base font-medium text-white transition hover:bg-neutral-700" />
        </div>
        <p>
          You can also block or delete cookies in your browser settings. To
          access or delete analytics data linked to your account, including what
          PostHog already holds, email us at{" "}
          <a href={`mailto:${siteConfig.contact.support}`}>
            {siteConfig.contact.support}
          </a>
          .
        </p>
      </LegalSection>

      <LegalSection
        id="retention"
        title="6. How long we keep it"
        summary={`Analytics records are deleted automatically after ${retentionMonths} months.`}
      >
        <p>
          Visit and page view records are removed automatically{" "}
          {retentionMonths} months after they were recorded. Aggregated figures
          that don&apos;t identify anyone may be kept longer. PostHog keeps its
          records for the period set on our PostHog account, and deletes them
          sooner if you ask us to.
        </p>
      </LegalSection>

      <LegalSection
        id="contact"
        title="7. Contact"
        summary="Questions about cookies or your data."
      >
        <p>
          Email{" "}
          <a href={`mailto:${siteConfig.contact.support}`}>
            {siteConfig.contact.support}
          </a>{" "}
          or use our <Link href="/contact">contact page</Link>. See our{" "}
          <Link href="/privacy-policy">privacy policy</Link> for how we handle
          personal data in general.
        </p>
      </LegalSection>
    </LegalDocument>
  );
}
