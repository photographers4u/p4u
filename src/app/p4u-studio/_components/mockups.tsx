import {
  BellRing,
  CalendarDays,
  Check,
  CheckCheck,
  CheckCircle2,
  ChevronDown,
  ChevronLeft,
  FileText,
  Link2,
  Lock,
  MapPin,
  MessageCircle,
  Phone,
} from "lucide-react";
import Image from "next/image";
import type { ReactNode } from "react";
import { InstagramGlyph } from "@/components/brand-icons";
import { cn } from "@/lib/utils";
import { SAMPLE_STUDIO } from "./content";

/**
 * Product mockups for the P4U Studio sales page. They are drawn in code with a
 * made-up studio instead of screenshots, so they stay sharp at every size and
 * never show a real photographer's or client's details. The booking page
 * mirrors the layout of /book/[slug].
 */

const BOOKING_URL = `photographers4u.com/book/${SAMPLE_STUDIO.slug}`;

const SAMPLE_LEAD = {
  name: "Priya Deshmukh",
  phone: "+91 98220 41736",
  shootType: "Wedding",
  date: "12 Feb 2027",
  venue: "Koregaon Park, Pune",
  budget: "₹2,50,000",
};

// ---------------------------------------------------------------------------
// Shared pieces
// ---------------------------------------------------------------------------

/** A phone: bezel, island, status bar and an in-app browser address bar. */
function PhoneFrame({
  label,
  className,
  children,
}: {
  label: string;
  className?: string;
  children: ReactNode;
}) {
  return (
    <div
      role="img"
      aria-label={label}
      className={cn(
        "relative rounded-[2.75rem] bg-neutral-900 p-2.5 shadow-[0_40px_80px_-30px_rgba(0,0,0,0.45)] ring-1 ring-black/10 select-none",
        className,
      )}
    >
      <div className="relative flex h-full flex-col overflow-hidden rounded-[2.2rem] bg-white text-left text-neutral-900">
        <div className="flex h-9 shrink-0 items-center justify-between px-6 text-[11px] font-semibold">
          <span>9:41</span>
          <span className="absolute top-2 left-1/2 h-5 w-20 -translate-x-1/2 rounded-full bg-neutral-900" />
          <span className="flex items-center gap-1">
            <span className="h-2 w-3.5 rounded-[2px] bg-neutral-900" />
          </span>
        </div>
        <div className="mx-3 mb-2 flex h-7 shrink-0 items-center justify-center gap-1 rounded-lg bg-neutral-100 text-[10px] text-neutral-500">
          <Lock className="size-2.5" aria-hidden />
          <span className="truncate">{BOOKING_URL}</span>
        </div>
        <div className="min-h-0 flex-1 overflow-hidden">{children}</div>
      </div>
    </div>
  );
}

function Field({
  value,
  placeholder,
  icon,
}: {
  value?: string;
  placeholder: string;
  icon?: ReactNode;
}) {
  return (
    <div className="flex h-8 items-center justify-between gap-2 rounded-lg border border-neutral-200 bg-white px-2.5 text-[11px]">
      <span
        className={cn(
          "truncate",
          value ? "text-neutral-900" : "text-neutral-400",
        )}
      >
        {value ?? placeholder}
      </span>
      {icon}
    </div>
  );
}

/** Same structure as the live /book/[slug] page, scaled for a phone. */
function BookingPageScreen({ filled = false }: { filled?: boolean }) {
  const lead = filled ? SAMPLE_LEAD : null;
  return (
    <div>
      <div className="relative aspect-video w-full overflow-hidden bg-neutral-100">
        <Image
          src={SAMPLE_STUDIO.cover}
          alt=""
          fill
          sizes="320px"
          className="object-cover object-[50%_35%]"
        />
      </div>
      <div className="space-y-3 px-4 pt-3.5 pb-4">
        <div>
          <p className="text-[9px] font-medium tracking-wider text-primary uppercase">
            {SAMPLE_STUDIO.name}
          </p>
          <p className="mt-0.5 text-base leading-tight font-semibold tracking-tight">
            {SAMPLE_STUDIO.headline}
          </p>
          <p className="mt-1 flex items-center gap-1 text-[10px] text-neutral-500">
            <MapPin className="size-2.5" aria-hidden />
            {SAMPLE_STUDIO.city}
          </p>
        </div>
        <div className="space-y-2">
          <Field value={lead?.name} placeholder="Your name" />
          <Field value={lead?.phone} placeholder="Phone / WhatsApp" />
          <Field
            value={lead?.shootType}
            placeholder="Shoot type"
            icon={<ChevronDown className="size-3 text-neutral-400" />}
          />
          <Field
            value={lead?.date}
            placeholder="Event date"
            icon={<CalendarDays className="size-3 text-neutral-400" />}
          />
          <Field value={lead?.venue} placeholder="Venue" />
          <div className="grid grid-cols-2 gap-2">
            <Field value={filled ? "300" : undefined} placeholder="Guests" />
            <Field value={lead?.budget} placeholder="Budget (₹)" />
          </div>
          <div className="flex h-9 items-center justify-center rounded-lg bg-primary text-[11px] font-medium text-white">
            Send enquiry
          </div>
        </div>
      </div>
    </div>
  );
}

/** Small floating card, used to annotate the phone. */
function Callout({
  className,
  children,
}: {
  className?: string;
  children: ReactNode;
}) {
  return (
    <div
      aria-hidden
      className={cn(
        "absolute z-10 rounded-2xl bg-white p-3 text-left shadow-[0_16px_40px_-16px_rgba(0,0,0,0.35)] ring-1 ring-black/5",
        className,
      )}
    >
      {children}
    </div>
  );
}

function NewEnquiryCallout({ className }: { className?: string }) {
  return (
    <Callout className={cn("flex w-60 items-center gap-3", className)}>
      <span className="flex size-9 shrink-0 items-center justify-center rounded-xl bg-primary/10 text-primary">
        <BellRing className="size-4" />
      </span>
      <span className="min-w-0">
        <span className="block truncate text-xs font-semibold text-neutral-900">
          New enquiry · Instagram
        </span>
        <span className="block truncate text-[11px] text-neutral-500">
          {SAMPLE_LEAD.name} · {SAMPLE_LEAD.shootType}, {SAMPLE_LEAD.date}
        </span>
      </span>
    </Callout>
  );
}

// ---------------------------------------------------------------------------
// Hero
// ---------------------------------------------------------------------------

/** The booking page in a phone, with the bio link it lives behind. */
export function HeroBookingPhone() {
  return (
    <div className="relative mx-auto w-full max-w-[300px] sm:max-w-[320px]">
      <PhoneFrame
        label={`A sample P4U Studio booking page for ${SAMPLE_STUDIO.name} on a phone`}
        className="aspect-[9/19]"
      >
        <BookingPageScreen />
      </PhoneFrame>

      <Callout className="top-20 -left-6 w-56 sm:-left-28">
        <span className="flex items-center gap-2">
          <span className="flex size-8 shrink-0 items-center justify-center rounded-full bg-gradient-to-tr from-amber-400 via-rose-500 to-violet-600 text-white">
            <InstagramGlyph className="size-4" />
          </span>
          <span className="min-w-0">
            <span className="block text-xs font-semibold text-neutral-900">
              {SAMPLE_STUDIO.instagram}
            </span>
            <span className="block text-[11px] text-neutral-500">
              Wedding photographer · {SAMPLE_STUDIO.city}
            </span>
          </span>
        </span>
        <span className="mt-2 flex items-center gap-1 text-[11px] font-medium text-sky-700">
          <Link2 className="size-3 shrink-0" />
          <span className="truncate">{BOOKING_URL}</span>
        </span>
      </Callout>

      <NewEnquiryCallout className="-right-4 bottom-28 sm:-right-24" />
    </div>
  );
}

// ---------------------------------------------------------------------------
// Steps
// ---------------------------------------------------------------------------

/** Step 1: the client's view, form filled in, enquiry arriving in Studio. */
export function StepEnquiryMock() {
  return (
    <div className="relative h-full overflow-hidden">
      <PhoneFrame
        label="A client filling in the booking page"
        className="absolute top-6 left-1/2 w-60 -translate-x-1/2"
      >
        <BookingPageScreen filled />
      </PhoneFrame>
      <NewEnquiryCallout className="bottom-6 left-1/2 -translate-x-1/2" />
    </div>
  );
}

/** Step 2: the quotation link going out on WhatsApp. */
export function StepQuoteMock() {
  return (
    <div className="flex h-full items-center justify-center p-6">
      <div
        role="img"
        aria-label="A quotation link sent to a client on WhatsApp"
        className="w-full max-w-72 overflow-hidden rounded-2xl bg-[#efeae2] text-left shadow-[0_16px_40px_-16px_rgba(0,0,0,0.35)] ring-1 ring-black/5 select-none"
      >
        <div className="flex items-center gap-2 bg-[#075e54] px-3 py-2.5 text-white">
          <ChevronLeft className="size-4" aria-hidden />
          <span className="flex size-7 items-center justify-center rounded-full bg-white/20 text-[10px] font-semibold">
            PD
          </span>
          <span className="min-w-0 flex-1">
            <span className="block truncate text-xs font-semibold">
              {SAMPLE_LEAD.name}
            </span>
            <span className="block text-[10px] text-white/70">online</span>
          </span>
          <Phone className="size-3.5" aria-hidden />
        </div>
        <div className="space-y-2 p-3">
          <div className="ml-auto max-w-[88%] rounded-xl rounded-tr-sm bg-[#d9fdd3] p-1.5 shadow-sm">
            <div className="rounded-lg bg-white/70 p-2">
              <span className="flex items-center gap-1.5 text-[10px] font-semibold text-neutral-900">
                <FileText className="size-3 text-primary" aria-hidden />
                Quotation · {SAMPLE_STUDIO.name}
              </span>
              <span className="mt-1 block text-[10px] text-neutral-600">
                Wedding · 3 events · 12 Feb 2027
              </span>
              <span className="mt-1 block text-sm font-semibold text-neutral-900 tabular-nums">
                ₹2,45,000
              </span>
            </div>
            <p className="px-1 pt-1.5 text-[11px] leading-snug text-neutral-900">
              Hi Priya, here is your quotation. Open it to accept or ask for
              changes.
            </p>
            <p className="flex items-center justify-end gap-0.5 px-1 text-[9px] text-neutral-500">
              11:02
              <CheckCheck className="size-3 text-sky-500" aria-hidden />
            </p>
          </div>
          <div className="max-w-[80%] rounded-xl rounded-tl-sm bg-white p-2 shadow-sm">
            <p className="text-[11px] leading-snug text-neutral-900">
              Looks perfect! Accepted it just now 🙌
            </p>
            <p className="text-right text-[9px] text-neutral-500">11:20</p>
          </div>
        </div>
      </div>
    </div>
  );
}

const PIPELINE = ["New", "Quote sent", "Following up", "Booked"] as const;

/** Step 3: the follow-up reminder, then the enquiry booked as a project. */
export function StepBookedMock() {
  return (
    <div className="flex h-full items-center justify-center p-6">
      <div
        role="img"
        aria-label="A follow-up reminder and the enquiry moving to Booked"
        className="w-full max-w-80 space-y-3 text-left select-none"
      >
        <div className="rounded-2xl bg-white p-3.5 shadow-[0_16px_40px_-16px_rgba(0,0,0,0.3)] ring-1 ring-black/5">
          <p className="text-[10px] font-medium tracking-wider text-neutral-400 uppercase">
            Follow-ups
          </p>
          <div className="mt-2 flex items-center gap-2.5">
            <span className="flex size-8 shrink-0 items-center justify-center rounded-full bg-[#25D366]/15 text-[#128c7e]">
              <MessageCircle className="size-4" aria-hidden />
            </span>
            <span className="min-w-0 flex-1">
              <span className="block truncate text-xs font-semibold text-neutral-900">
                {SAMPLE_LEAD.name}
              </span>
              <span className="block truncate text-[10px] text-neutral-500">
                WhatsApp · 6:00 pm · follow-up #2
              </span>
            </span>
            <span className="rounded-full bg-amber-50 px-2 py-0.5 text-[10px] font-medium text-amber-700">
              Due today
            </span>
          </div>
        </div>

        <div className="rounded-2xl bg-white p-3.5 shadow-[0_16px_40px_-16px_rgba(0,0,0,0.3)] ring-1 ring-black/5">
          <div className="flex items-center gap-1">
            {PIPELINE.map((stage, index) => {
              const booked = stage === "Booked";
              return (
                <span key={stage} className="flex min-w-0 items-center gap-1">
                  <span
                    className={cn(
                      "truncate rounded-full px-2 py-0.5 text-[10px] font-medium whitespace-nowrap",
                      booked
                        ? "bg-emerald-600 text-white"
                        : "bg-neutral-100 text-neutral-500",
                    )}
                  >
                    {booked ? (
                      <Check className="mr-0.5 inline size-2.5" aria-hidden />
                    ) : null}
                    {stage}
                  </span>
                  {index < PIPELINE.length - 1 ? (
                    <span className="h-px w-2 shrink-0 bg-neutral-200" />
                  ) : null}
                </span>
              );
            })}
          </div>
          <div className="mt-3 flex items-center gap-2.5 rounded-xl bg-emerald-50 p-2.5 ring-1 ring-emerald-100">
            <CheckCircle2
              className="size-5 shrink-0 text-emerald-600"
              aria-hidden
            />
            <span className="min-w-0">
              <span className="block truncate text-[11px] font-semibold text-emerald-900">
                Project booked · Priya &amp; Rohan
              </span>
              <span className="block truncate text-[10px] text-emerald-700">
                Wedding · 3 events · 12 Feb 2027 · ₹2,45,000
              </span>
            </span>
          </div>
        </div>
      </div>
    </div>
  );
}
