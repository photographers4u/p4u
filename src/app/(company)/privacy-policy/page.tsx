import { CheckCircle2 } from "lucide-react";
import Link from "next/link";
import { LegalDocument, LegalSection } from "@/components/legal/legal-document";

const TOC = [
  { id: "collection", title: "1. Data we collect" },
  { id: "mobile-app", title: "2. Our mobile app" },
  { id: "usage", title: "3. How we use it" },
  { id: "security", title: "4. Security & storage" },
  { id: "cookies", title: "5. Cookies" },
  { id: "rights", title: "6. Your rights" },
];

function Pill({ children }: { children: string }) {
  return (
    <span className="inline-flex items-center gap-2 rounded-full bg-[#f1f4f2] px-4 py-2 text-base text-neutral-800">
      {children}
    </span>
  );
}

export default function PrivacyPolicyPage() {
  return (
    <LegalDocument
      title="Privacy policy"
      meta={["Last updated December 2026", "Version 2.7"]}
      toc={TOC}
      ctaTone="mist"
      summary="At Photographers4U, we value your trust. This policy describes how we handle your personal information across our platform. We keep it simple: we collect only what we need to help you create or hire, and we protect it with industry-leading security."
    >
      <LegalSection
        id="collection"
        title="1. Data we collect"
        summary="We collect information that identifies you or helps us provide our services."
      >
        <p>
          To operate effectively, we collect <strong>Identity Data</strong>{" "}
          (name, bio, profile photo), <strong>Contact Data</strong> (email,
          phone number, billing address), and <strong>Technical Data</strong>{" "}
          (IP address, device type) to ensure platform security.
        </p>
        <p>
          We also collect <strong>Usage Data</strong> through our own analytics:
          the pages you visit and for how long, the website that referred you,
          your approximate location (country, state and city, worked out from
          your IP address, which we don&apos;t store), and your device (type,
          maker and model, operating system, browser, screen size, language and
          time zone). If you choose <strong>Use my location</strong> and allow
          it in your browser, we also record your locality, rounded to about 1
          km. We also use <strong>PostHog</strong>, a product analytics service,
          to see how features are used and to find bugs: it records the pages
          you open, actions such as signing in or sending an enquiry, errors,
          and, if you are signed in, your account id, name, email and account
          type. PostHog stores this in the United States and processes it only
          on our instructions. The{" "}
          <Link href="/cookie-policy">cookie policy</Link> explains this in full
          and how to turn it off.
        </p>
        <div className="flex flex-wrap gap-3">
          {["Account information", "Payment details (via Stripe)"].map(
            (item) => (
              <span
                key={item}
                className="inline-flex items-center gap-2 rounded-full bg-[#f1f4f2] px-4 py-2 text-base text-neutral-800"
              >
                <CheckCircle2 className="size-4 text-green-600" aria-hidden />
                {item}
              </span>
            ),
          )}
        </div>
      </LegalSection>

      <LegalSection
        id="mobile-app"
        title="2. Our mobile app"
        summary="The Photographers4U app for iOS and Android collects less than the website."
      >
        <p>
          <strong>Signing in.</strong> You sign in to the app with your phone
          number. We send a one-time code to that number on WhatsApp, through a
          WhatsApp messaging provider, and keep your phone number as your
          account login.
        </p>
        <p>
          <strong>What the app stores.</strong> Your phone number and name, the
          photographers you save, and the enquiries you send. When you tap Call
          or email on a photographer&apos;s profile, we record that you
          contacted them.
        </p>
        <p>
          <strong>What photographers see.</strong> When you send an enquiry, the
          photographer receives the details you enter (name, phone number,
          venue, budget and message). When you tap Call, the photographer is
          told that you called, with your name.
        </p>
        <p>
          <strong>What the app doesn&apos;t do.</strong> The app has no
          analytics or advertising trackers, doesn&apos;t access your location,
          contacts or photos, and doesn&apos;t track you across other apps or
          websites. It stores only your sign-in session on your device.
        </p>
      </LegalSection>

      <LegalSection
        id="usage"
        title="3. How we use it"
        summary="We use your data to facilitate bookings and improve your experience."
      >
        <p>
          Your data allows us to process payments, verify identities, and
          connect photographers with clients. We also use aggregated,
          non-identifying data to improve our search algorithms and platform
          performance, to decide which devices and apps to build for, and to
          report our growth (for example visits per city) to partners and
          investors.
        </p>
        <p>
          <strong>
            We do not sell your personal data to third-party advertisers.
            Period.
          </strong>
        </p>
      </LegalSection>

      <LegalSection
        id="security"
        title="4. Security & storage"
        summary="Your data is encrypted and stored in secure, world-class data centers."
      >
        <p>
          We use <strong>TLS 1.3 encryption</strong> for all data in transit and{" "}
          <strong>AES-256 encryption</strong> for data at rest. Our systems
          undergo regular security audits to prevent unauthorized access.
        </p>
        <div className="flex flex-wrap gap-3">
          <Pill>SOC2 compliant</Pill>
          <Pill>GDPR ready</Pill>
        </div>
      </LegalSection>

      <LegalSection
        id="cookies"
        title="5. Cookies"
        summary="We use cookies to keep you logged in, remember your preferences and run our analytics."
      >
        <p>
          Essential cookies are necessary for the platform to function.
          Analytics cookies are on by default and you can turn them off at any
          time from <strong>Cookie settings</strong> in the footer; doing so
          also deletes the analytics data recorded for your browser and stops
          PostHog. Analytics records are deleted automatically after 24 months.
          See our <Link href="/cookie-policy">cookie policy</Link> for the full
          list.
        </p>
      </LegalSection>

      <LegalSection
        id="rights"
        title="6. Your rights"
        summary="You are in control of your information at all times."
      >
        <p>
          You have the right to access, correct, or delete your personal data.
          You can export your data at any time from your account settings. If
          you wish to close your account, we will purge your personal records
          from our active databases within 30 days.
        </p>
        <p>
          <strong>Deleting your account in the app.</strong> Go to{" "}
          <strong>Account</strong> and tap <strong>Delete account</strong>, then
          confirm with the code we send on WhatsApp. Your account, saved
          photographers and notifications are deleted straight away, and your
          past visits and contact taps are no longer linked to you. Enquiries
          you have already sent stay with the photographers who received them.
          Photographer and studio accounts can&apos;t be deleted from the app;{" "}
          <Link href="/contact">contact us</Link> to close one.
        </p>
      </LegalSection>
    </LegalDocument>
  );
}
