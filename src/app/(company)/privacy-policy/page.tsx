import { CheckCircle2 } from "lucide-react";
import { LegalDocument, LegalSection } from "@/components/legal/legal-document";

const TOC = [
  { id: "collection", title: "1. Data we collect" },
  { id: "usage", title: "2. How we use it" },
  { id: "security", title: "3. Security & storage" },
  { id: "cookies", title: "4. Cookies" },
  { id: "rights", title: "5. Your rights" },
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
      meta={["Last updated January 2026", "Version 2.4"]}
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
          billing address), and <strong>Technical Data</strong> (IP address,
          device type) to ensure platform security.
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
        id="usage"
        title="2. How we use it"
        summary="We use your data to facilitate bookings and improve your experience."
      >
        <p>
          Your data allows us to process payments, verify identities, and
          connect photographers with clients. We also use aggregated,
          non-identifying data to improve our search algorithms and platform
          performance.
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
        title="3. Security & storage"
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
        title="4. Cookies"
        summary="We use cookies to keep you logged in and remember your preferences."
      >
        <p>
          Essential cookies are necessary for the platform to function. You can
          control non-essential cookies via your browser settings, though this
          may impact certain personalized features of the site.
        </p>
      </LegalSection>

      <LegalSection
        id="rights"
        title="5. Your rights"
        summary="You are in control of your information at all times."
      >
        <p>
          You have the right to access, correct, or delete your personal data.
          You can export your data at any time from your account settings. If
          you wish to close your account, we will purge your personal records
          from our active databases within 30 days.
        </p>
      </LegalSection>
    </LegalDocument>
  );
}
