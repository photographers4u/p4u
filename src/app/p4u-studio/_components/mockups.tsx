import {
  ArrowDown,
  ArrowRight,
  Calendar,
  Check,
  CheckCircle2,
  FileSignature,
  Globe,
  HardDrive,
  LayoutDashboard,
  type LucideIcon,
  Plus,
  Send,
  Sparkles,
  UserRound,
} from "lucide-react";
import Image from "next/image";
import type { ReactNode } from "react";
import { cn } from "@/lib/utils";

/**
 * Product mockups for the P4U Studio landing page. They are drawn in code with
 * demo data instead of screenshots so they stay sharp at every size and always
 * match the product name and palette.
 */

// ---------------------------------------------------------------------------
// Shared pieces
// ---------------------------------------------------------------------------

type Tone = "green" | "amber" | "violet" | "blue" | "rose" | "neutral";

const TONES: Record<Tone, string> = {
  green: "bg-emerald-50 text-emerald-700",
  amber: "bg-amber-50 text-amber-700",
  violet: "bg-violet-50 text-violet-700",
  blue: "bg-sky-50 text-sky-700",
  rose: "bg-rose-50 text-rose-700",
  neutral: "bg-neutral-100 text-neutral-600",
};

function Chip({ tone, children }: { tone: Tone; children: ReactNode }) {
  return (
    <span
      className={cn(
        "inline-flex shrink-0 items-center gap-1 rounded-full px-2 py-0.5 text-[10px] font-medium whitespace-nowrap",
        TONES[tone],
      )}
    >
      {children}
    </span>
  );
}

const AVATAR_COLORS = [
  "bg-violet-500",
  "bg-amber-500",
  "bg-emerald-500",
  "bg-sky-500",
  "bg-rose-500",
];

function Avatar({
  name,
  index = 0,
  className,
}: {
  name: string;
  index?: number;
  className?: string;
}) {
  const initials = name
    .split(" ")
    .map((part) => part[0])
    .slice(0, 2)
    .join("");
  return (
    <span
      className={cn(
        "flex size-6 shrink-0 items-center justify-center rounded-full text-[9px] font-semibold text-white ring-2 ring-white",
        AVATAR_COLORS[index % AVATAR_COLORS.length],
        className,
      )}
    >
      {initials}
    </span>
  );
}

function AvatarStack({ names }: { names: string[] }) {
  return (
    <span className="flex -space-x-1.5">
      {names.map((name, i) => (
        <Avatar
          key={name}
          name={name}
          index={i}
          className="size-5 text-[8px]"
        />
      ))}
    </span>
  );
}

/** App window: traffic-light bar plus a white canvas that fills its parent. */
function AppWindow({
  title,
  label,
  className,
  children,
}: {
  title: string;
  label: string;
  className?: string;
  children: ReactNode;
}) {
  return (
    <div
      role="img"
      aria-label={label}
      className={cn(
        "flex flex-col overflow-hidden rounded-2xl bg-white text-left text-neutral-900 shadow-[0_1px_2px_rgba(0,0,0,0.06),0_12px_32px_-12px_rgba(0,0,0,0.18)] ring-1 ring-black/5 select-none",
        className,
      )}
    >
      <div className="flex h-8 shrink-0 items-center gap-1.5 border-b border-neutral-100 px-3">
        <span className="size-2 rounded-full bg-[#ff5f57]" />
        <span className="size-2 rounded-full bg-[#febc2e]" />
        <span className="size-2 rounded-full bg-[#28c840]" />
        <span className="ml-2 truncate text-[10px] font-medium text-neutral-400">
          P4U Studio · {title}
        </span>
      </div>
      <div className="min-h-0 flex-1 overflow-hidden p-4">{children}</div>
    </div>
  );
}

function Heading({ title, action }: { title: string; action?: ReactNode }) {
  return (
    <div className="mb-3 flex items-center justify-between gap-2">
      <p className="truncate text-sm font-semibold">{title}</p>
      {action}
    </div>
  );
}

function PrimaryButton({ children }: { children: ReactNode }) {
  return (
    <span className="inline-flex shrink-0 items-center gap-1 rounded-md bg-violet-600 px-2 py-1 text-[10px] font-medium whitespace-nowrap text-white">
      {children}
    </span>
  );
}

/** Photo that fills its (sized, positioned) parent. */
export function Photo({
  src,
  alt,
  sizes,
  className,
  priority,
  children,
}: {
  src: string;
  alt: string;
  sizes: string;
  className?: string;
  priority?: boolean;
  children?: ReactNode;
}) {
  return (
    <div className={cn("relative overflow-hidden bg-neutral-100", className)}>
      <Image
        src={src}
        alt={alt}
        fill
        sizes={sizes}
        priority={priority}
        className="object-cover"
      />
      {children}
    </div>
  );
}

// ---------------------------------------------------------------------------
// Hero collage
// ---------------------------------------------------------------------------

export function HeroClientPhoto() {
  return (
    <Photo
      src="/hero-images/10036.jpg"
      alt="Bride and groom laughing during their wedding ceremony"
      sizes="(min-width: 1024px) 260px, 33vw"
      priority
      className="h-[37%] rounded-2xl"
    >
      <div className="absolute inset-x-3 bottom-3 rounded-xl bg-white/90 p-2.5 shadow-lg backdrop-blur">
        <p className="flex items-center gap-1 text-[10px] font-semibold text-violet-700">
          <Sparkles className="size-3" aria-hidden />
          AI edit note
        </p>
        <p className="mt-1 text-[10px] leading-snug text-neutral-700">
          Warm the skin tones and soften the background haze.
        </p>
      </div>
    </Photo>
  );
}

const HERO_TASKS: {
  name: string;
  owner: string;
  tone: Tone;
  status: string;
}[] = [
  { name: "Cull haldi photos", owner: "Neha K", tone: "green", status: "Done" },
  { name: "Colour grade", owner: "Arjun S", tone: "amber", status: "Editing" },
  {
    name: "Wedding teaser",
    owner: "Kabir M",
    tone: "violet",
    status: "Review",
  },
  { name: "Album design", owner: "Neha K", tone: "neutral", status: "To do" },
  { name: "Reels × 3", owner: "Arjun S", tone: "neutral", status: "To do" },
];

export function HeroPostProductionTasks() {
  return (
    <div
      role="img"
      aria-label="Post production tasks with owners and status"
      className="flex flex-1 flex-col overflow-hidden rounded-2xl bg-[#ecebe8] p-4"
    >
      <p className="text-xs font-semibold text-neutral-900">Post production</p>
      <p className="text-[10px] text-neutral-500">Ananya & Rohan · Wedding</p>
      <ul className="mt-3 space-y-2">
        {HERO_TASKS.map((task, i) => (
          <li
            key={task.name}
            className="flex items-center gap-2 rounded-lg bg-white px-2.5 py-2 shadow-sm"
          >
            <Avatar name={task.owner} index={i} className="size-5 ring-0" />
            <span className="min-w-0 flex-1 truncate text-[11px] font-medium text-neutral-800">
              {task.name}
            </span>
            <span className="hidden sm:inline-flex">
              <Chip tone={task.tone}>{task.status}</Chip>
            </span>
          </li>
        ))}
      </ul>
      <div className="mt-auto pt-3">
        <div className="flex justify-between text-[10px] text-neutral-500">
          <span>Delivery progress</span>
          <span>1 of 5 done</span>
        </div>
        <div className="mt-1.5 h-1.5 overflow-hidden rounded-full bg-white">
          <div className="h-full w-[20%] rounded-full bg-violet-600" />
        </div>
      </div>
    </div>
  );
}

export function HeroProjectApproved() {
  return (
    <div
      role="img"
      aria-label="Project card showing an approved quote"
      className="flex h-[28%] flex-col justify-between rounded-2xl bg-white p-4 shadow-[0_12px_32px_-16px_rgba(0,0,0,0.25)] ring-1 ring-black/5"
    >
      <div className="flex items-start justify-between gap-2">
        <div className="min-w-0">
          <p className="truncate text-sm font-semibold text-neutral-900">
            Ananya & Rohan
          </p>
          <p className="truncate text-[11px] text-neutral-500">
            Wedding · 14 Feb 2027 · Pune
          </p>
        </div>
        <Chip tone="green">
          <Check className="size-3" aria-hidden />
          Approved
        </Chip>
      </div>
      <p className="flex items-center gap-1.5 truncate text-[11px] text-neutral-600">
        <Calendar className="size-3.5 shrink-0 text-violet-600" aria-hidden />
        Next: Haldi · 12 Feb, 9:00 am
      </p>
      <div className="flex items-end justify-between">
        <div>
          <p className="text-[10px] text-neutral-400">Quote total</p>
          <p className="text-lg font-semibold tracking-tight text-neutral-900">
            ₹3,20,000
          </p>
        </div>
        <AvatarStack names={["Arjun S", "Neha K", "Kabir M"]} />
      </div>
    </div>
  );
}

export function HeroProjectShared() {
  return (
    <div
      role="img"
      aria-label="Client portal link shared with the client"
      className="flex h-[37%] flex-col rounded-2xl bg-white p-4 shadow-[0_12px_32px_-16px_rgba(0,0,0,0.25)] ring-1 ring-black/5"
    >
      <div className="flex items-center justify-between gap-2">
        <p className="truncate text-sm font-semibold text-neutral-900">
          Meera & Kunal
        </p>
        <Chip tone="blue">
          <Send className="size-3" aria-hidden />
          Shared
        </Chip>
      </div>
      <p className="text-[11px] text-neutral-500">Engagement · 22 Dec 2026</p>
      <div className="mt-3 flex items-center gap-2 rounded-lg bg-neutral-50 px-2.5 py-2 ring-1 ring-neutral-100">
        <Globe className="size-3.5 shrink-0 text-neutral-400" aria-hidden />
        <span className="min-w-0 flex-1 truncate text-[11px] text-neutral-600">
          portal.p4u.studio/meera-kunal
        </span>
        <span className="rounded bg-neutral-900 px-1.5 py-0.5 font-mono text-[10px] text-white">
          PIN 4821
        </span>
      </div>
      <ul className="mt-auto space-y-1.5 pt-3 text-[11px]">
        {[
          ["Schedule", "Viewed"],
          ["Quote", "Accepted"],
          ["Contract", "Awaiting signature"],
        ].map(([item, state], i) => (
          <li key={item} className="flex items-center justify-between gap-2">
            <span className="flex items-center gap-1.5 text-neutral-700">
              <CheckCircle2
                className={cn(
                  "size-3.5",
                  i < 2 ? "text-emerald-500" : "text-neutral-300",
                )}
                aria-hidden
              />
              {item}
            </span>
            <span className="truncate text-neutral-400">{state}</span>
          </li>
        ))}
      </ul>
    </div>
  );
}

export function HeroDeliveredPhoto() {
  return (
    <Photo
      src="/hero-images/10039.jpg"
      alt="Couple seated together at a traditional ceremony"
      sizes="(min-width: 1024px) 400px, 50vw"
      priority
      className="flex-1 rounded-2xl"
    >
      <span className="absolute top-3 left-3 inline-flex items-center gap-1 rounded-full bg-white/90 px-2.5 py-1 text-[11px] font-medium text-emerald-700 shadow backdrop-blur">
        <CheckCircle2 className="size-3.5" aria-hidden />
        Delivered · 1,248 photos
      </span>
    </Photo>
  );
}

// ---------------------------------------------------------------------------
// Operating system section
// ---------------------------------------------------------------------------

const PROJECT_ROWS: {
  name: string;
  type: string;
  date: string;
  amount: string;
  tone: Tone;
  status: string;
}[] = [
  {
    name: "Ananya & Rohan",
    type: "Wedding",
    date: "14 Feb 2027",
    amount: "₹3,20,000",
    tone: "green",
    status: "Booked",
  },
  {
    name: "Meera & Kunal",
    type: "Engagement",
    date: "22 Dec 2026",
    amount: "₹85,000",
    tone: "blue",
    status: "Quote sent",
  },
  {
    name: "Isha's baby shoot",
    type: "Baby shoot",
    date: "18 Dec 2026",
    amount: "₹18,500",
    tone: "green",
    status: "Booked",
  },
  {
    name: "Kavya & Aditya",
    type: "Pre-wedding",
    date: "9 Jan 2027",
    amount: "₹65,000",
    tone: "amber",
    status: "Editing",
  },
  {
    name: "Sharma family",
    type: "Portrait",
    date: "28 Nov 2026",
    amount: "₹22,000",
    tone: "violet",
    status: "Delivered",
  },
  {
    name: "Nikita & Varun",
    type: "Wedding",
    date: "3 Mar 2027",
    amount: "₹4,10,000",
    tone: "neutral",
    status: "Enquiry",
  },
];

export function ProjectsTableMock({ className }: { className?: string }) {
  return (
    <AppWindow
      title="Projects"
      label="Projects table with name, amount, date and status"
      className={className}
    >
      <Heading
        title="Projects"
        action={
          <PrimaryButton>
            <Plus className="size-3" aria-hidden />
            New project
          </PrimaryButton>
        }
      />
      <div className="mb-2 flex gap-3 border-b border-neutral-100 text-[11px]">
        {["All", "Active", "Completed", "Archived"].map((tab, i) => (
          <span
            key={tab}
            className={cn(
              "pb-1.5",
              i === 0
                ? "border-b-2 border-violet-600 font-medium text-neutral-900"
                : "text-neutral-400",
            )}
          >
            {tab}
          </span>
        ))}
      </div>
      <table className="w-full table-fixed text-[11px]">
        <thead>
          <tr className="text-left text-[9px] tracking-wide text-neutral-400 uppercase">
            <th className="w-[38%] py-1.5 font-medium">Project</th>
            <th className="hidden py-1.5 font-medium sm:table-cell">Date</th>
            <th className="py-1.5 font-medium">Amount</th>
            <th className="py-1.5 text-right font-medium">Status</th>
          </tr>
        </thead>
        <tbody>
          {PROJECT_ROWS.map((row) => (
            <tr key={row.name} className="border-t border-neutral-100">
              <td className="py-2 pr-2">
                <p className="truncate font-medium">{row.name}</p>
                <p className="truncate text-[10px] text-neutral-400">
                  {row.type}
                </p>
              </td>
              <td className="hidden py-2 text-neutral-500 sm:table-cell">
                {row.date}
              </td>
              <td className="py-2 font-medium tabular-nums">{row.amount}</td>
              <td className="py-2 text-right">
                <Chip tone={row.tone}>{row.status}</Chip>
              </td>
            </tr>
          ))}
        </tbody>
      </table>
    </AppWindow>
  );
}

// ---------------------------------------------------------------------------
// Workflow tabs
// ---------------------------------------------------------------------------

function EnquiryFlowMock({ className }: { className?: string }) {
  const sources = [
    { icon: Globe, label: "Landing page", count: 18 },
    { icon: UserRound, label: "P4U profile", count: 12 },
    { icon: Plus, label: "Added by you", count: 6 },
  ];
  const leads = [
    {
      name: "Priya Deshmukh",
      event: "Wedding · Feb",
      source: "Landing page",
      tone: "violet" as Tone,
    },
    {
      name: "Rahul Joshi",
      event: "Pre-wedding · Jan",
      source: "P4U profile",
      tone: "blue" as Tone,
    },
    {
      name: "Sneha Patil",
      event: "Baby shoot · Dec",
      source: "Manual",
      tone: "neutral" as Tone,
    },
  ];
  return (
    <AppWindow
      title="Enquiries"
      label="Enquiries flowing from lead sources into a booked project"
      className={className}
    >
      <div className="flex h-full flex-col justify-center">
        <div className="grid grid-cols-3 gap-2">
          {sources.map((source) => (
            <div
              key={source.label}
              className="rounded-xl bg-neutral-50 p-2.5 ring-1 ring-neutral-100"
            >
              <source.icon className="size-3.5 text-violet-600" aria-hidden />
              <p className="mt-1.5 text-lg leading-none font-semibold">
                {source.count}
              </p>
              <p className="mt-1 truncate text-[10px] text-neutral-500">
                {source.label}
              </p>
            </div>
          ))}
        </div>
        <ArrowDown
          className="mx-auto my-2 size-4 shrink-0 text-neutral-300"
          aria-hidden
        />
        <div className="rounded-xl ring-1 ring-neutral-100">
          {leads.map((lead, i) => (
            <div
              key={lead.name}
              className={cn(
                "flex items-center gap-2 px-3 py-2",
                i > 0 && "border-t border-neutral-100",
                i === 0 && "bg-violet-50/60",
              )}
            >
              <Avatar name={lead.name} index={i} className="ring-0" />
              <div className="min-w-0 flex-1">
                <p className="truncate text-[11px] font-medium">{lead.name}</p>
                <p className="truncate text-[10px] text-neutral-400">
                  {lead.event}
                </p>
              </div>
              <Chip tone={lead.tone}>{lead.source}</Chip>
              {i === 0 ? (
                <PrimaryButton>
                  Convert
                  <ArrowRight className="size-3" aria-hidden />
                </PrimaryButton>
              ) : null}
            </div>
          ))}
        </div>
        <ArrowDown
          className="mx-auto my-2 size-4 shrink-0 text-neutral-300"
          aria-hidden
        />
        <div className="flex items-center gap-3 rounded-xl bg-emerald-50 p-3 ring-1 ring-emerald-100">
          <CheckCircle2
            className="size-5 shrink-0 text-emerald-600"
            aria-hidden
          />
          <div className="min-w-0">
            <p className="truncate text-[11px] font-semibold text-emerald-900">
              Project created · Priya & Siddharth
            </p>
            <p className="truncate text-[10px] text-emerald-700">
              Wedding · 3 events · 12 Feb 2027
            </p>
          </div>
        </div>
      </div>
    </AppWindow>
  );
}

function ProjectOverviewMock({ className }: { className?: string }) {
  const events = [
    { name: "Haldi", date: "12 Feb", crew: ["Arjun S", "Neha K"] },
    { name: "Sangeet", date: "13 Feb", crew: ["Arjun S", "Kabir M", "Neha K"] },
    {
      name: "Wedding",
      date: "14 Feb",
      crew: ["Arjun S", "Kabir M", "Neha K", "Riya P"],
    },
  ];
  return (
    <AppWindow
      title="Project"
      label="Project overview with events, crew, quote and contract"
      className={className}
    >
      <div className="flex items-start justify-between gap-2">
        <div className="min-w-0">
          <p className="truncate text-sm font-semibold">Ananya & Rohan</p>
          <p className="truncate text-[10px] text-neutral-400">
            Wedding · The Westin, Pune
          </p>
        </div>
        <Chip tone="green">Active</Chip>
      </div>
      <div className="mt-3 mb-3 flex gap-3 border-b border-neutral-100 text-[11px]">
        {["Overview", "Events", "Quote", "Payments", "Contract"].map(
          (tab, i) => (
            <span
              key={tab}
              className={cn(
                "pb-1.5",
                i === 0
                  ? "border-b-2 border-violet-600 font-medium"
                  : "text-neutral-400",
              )}
            >
              {tab}
            </span>
          ),
        )}
      </div>
      <p className="mb-1.5 text-[10px] font-medium tracking-wide text-neutral-400 uppercase">
        Events
      </p>
      <ul className="space-y-1.5">
        {events.map((event) => (
          <li
            key={event.name}
            className="flex items-center gap-2 rounded-lg bg-neutral-50 px-2.5 py-2"
          >
            <Calendar className="size-3.5 text-violet-600" aria-hidden />
            <span className="flex-1 text-[11px] font-medium">{event.name}</span>
            <span className="text-[10px] text-neutral-400">{event.date}</span>
            <AvatarStack names={event.crew} />
          </li>
        ))}
      </ul>
      <div className="mt-3 grid grid-cols-2 gap-2">
        <div className="rounded-lg p-2.5 ring-1 ring-neutral-100">
          <p className="text-[10px] text-neutral-400">Quote</p>
          <p className="text-sm font-semibold">₹3,20,000</p>
          <Chip tone="green">Accepted</Chip>
        </div>
        <div className="rounded-lg p-2.5 ring-1 ring-neutral-100">
          <p className="text-[10px] text-neutral-400">Contract</p>
          <p className="flex items-center gap-1 text-sm font-semibold">
            <FileSignature className="size-3.5" aria-hidden />
            Signed
          </p>
          <span className="text-[10px] text-neutral-400">on 2 Dec 2026</span>
        </div>
      </div>
    </AppWindow>
  );
}

function PaymentsMock({ className }: { className?: string }) {
  const instalments = [
    {
      name: "Booking advance",
      due: "2 Dec 2026",
      amount: "₹96,000",
      tone: "green" as Tone,
      status: "Paid",
    },
    {
      name: "Before event",
      due: "5 Feb 2027",
      amount: "₹1,28,000",
      tone: "amber" as Tone,
      status: "Due",
    },
    {
      name: "On delivery",
      due: "30 Mar 2027",
      amount: "₹96,000",
      tone: "neutral" as Tone,
      status: "Planned",
    },
  ];
  return (
    <AppWindow
      title="Payments"
      label="Project payments with instalment plan and amount due"
      className={className}
    >
      <Heading
        title="Payments · Ananya & Rohan"
        action={
          <PrimaryButton>
            <Plus className="size-3" aria-hidden />
            Record
          </PrimaryButton>
        }
      />
      <div className="rounded-xl bg-neutral-950 p-3 text-white">
        <div className="flex items-end justify-between">
          <div>
            <p className="text-[10px] text-white/60">Total incl. 18% GST</p>
            <p className="text-xl font-semibold tracking-tight">₹3,20,000</p>
          </div>
          <p className="text-right text-[10px] text-white/60">
            Balance
            <span className="block text-sm font-semibold text-amber-300">
              ₹2,24,000
            </span>
          </p>
        </div>
        <div className="mt-3 h-1.5 overflow-hidden rounded-full bg-white/15">
          <div className="h-full w-[30%] rounded-full bg-emerald-400" />
        </div>
        <p className="mt-1.5 text-[10px] text-white/60">30% received</p>
      </div>
      <p className="mt-3 mb-1.5 text-[10px] font-medium tracking-wide text-neutral-400 uppercase">
        Instalments
      </p>
      <ul className="space-y-1.5">
        {instalments.map((item) => (
          <li
            key={item.name}
            className="flex items-center gap-2 rounded-lg px-2.5 py-2 ring-1 ring-neutral-100"
          >
            <div className="min-w-0 flex-1">
              <p className="truncate text-[11px] font-medium">{item.name}</p>
              <p className="text-[10px] text-neutral-400">{item.due}</p>
            </div>
            <span className="text-[11px] font-medium tabular-nums">
              {item.amount}
            </span>
            <Chip tone={item.tone}>{item.status}</Chip>
          </li>
        ))}
      </ul>
    </AppWindow>
  );
}

const CALENDAR_EVENTS: {
  day: number;
  start: number;
  span: number;
  name: string;
  crew: string[];
  color: string;
}[] = [
  {
    day: 0,
    start: 0,
    span: 2,
    name: "Haldi · Ananya",
    crew: ["Arjun S", "Neha K"],
    color: "bg-amber-100 text-amber-900 border-amber-400",
  },
  {
    day: 1,
    start: 2,
    span: 3,
    name: "Sangeet · Ananya",
    crew: ["Arjun S", "Kabir M"],
    color: "bg-violet-100 text-violet-900 border-violet-500",
  },
  {
    day: 2,
    start: 1,
    span: 4,
    name: "Wedding · Ananya",
    crew: ["Arjun S", "Kabir M", "Neha K"],
    color: "bg-rose-100 text-rose-900 border-rose-400",
  },
  {
    day: 3,
    start: 0,
    span: 2,
    name: "Baby shoot · Isha",
    crew: ["Riya P"],
    color: "bg-sky-100 text-sky-900 border-sky-400",
  },
  {
    day: 4,
    start: 3,
    span: 2,
    name: "Engagement · Meera",
    crew: ["Kabir M", "Riya P"],
    color: "bg-emerald-100 text-emerald-900 border-emerald-500",
  },
  {
    day: 5,
    start: 1,
    span: 3,
    name: "Pre-wedding · Kavya",
    crew: ["Neha K"],
    color: "bg-violet-100 text-violet-900 border-violet-500",
  },
];

function CrewCalendarMock({ className }: { className?: string }) {
  const days = ["Mon 8", "Tue 9", "Wed 10", "Thu 11", "Fri 12", "Sat 13"];
  const slots = ["8 am", "10 am", "12 pm", "2 pm", "4 pm", "6 pm"];
  return (
    <AppWindow
      title="Crew scheduling"
      label="Week calendar of events with crew assigned"
      className={className}
    >
      <Heading
        title="Crew scheduling"
        action={
          <span className="flex overflow-hidden rounded-md text-[10px] ring-1 ring-neutral-200">
            {["Day", "Week", "Month"].map((view) => (
              <span
                key={view}
                className={cn(
                  "px-2 py-0.5",
                  view === "Week" && "bg-violet-600 text-white",
                )}
              >
                {view}
              </span>
            ))}
          </span>
        }
      />
      <div className="grid grid-cols-[2.25rem_repeat(6,minmax(0,1fr))] text-[9px]">
        <span />
        {days.map((day) => (
          <span
            key={day}
            className="truncate pb-1.5 text-center font-medium text-neutral-500"
          >
            {day}
          </span>
        ))}
        <div className="col-span-7 grid grid-cols-subgrid">
          <div className="flex flex-col">
            {slots.map((slot) => (
              <span key={slot} className="h-9 text-neutral-400">
                {slot}
              </span>
            ))}
          </div>
          {days.map((day, dayIndex) => (
            <div
              key={day}
              className="relative border-l border-neutral-100 bg-[repeating-linear-gradient(180deg,transparent_0,transparent_35px,#f5f5f5_35px,#f5f5f5_36px)]"
            >
              {CALENDAR_EVENTS.filter((e) => e.day === dayIndex).map((e) => (
                <div
                  key={e.name}
                  className={cn(
                    "absolute inset-x-0.5 flex flex-col justify-between overflow-hidden rounded-md border-l-2 p-1",
                    e.color,
                  )}
                  style={{ top: e.start * 36 + 2, height: e.span * 36 - 4 }}
                >
                  <span className="line-clamp-2 leading-tight font-medium">
                    {e.name}
                  </span>
                  <AvatarStack names={e.crew} />
                </div>
              ))}
            </div>
          ))}
        </div>
      </div>
    </AppWindow>
  );
}

export const WORKFLOW_MOCKS: Record<
  string,
  (props: { className?: string }) => ReactNode
> = {
  enquiries: EnquiryFlowMock,
  projects: ProjectOverviewMock,
  payments: PaymentsMock,
  crew: CrewCalendarMock,
};

// ---------------------------------------------------------------------------
// Feature cards
// ---------------------------------------------------------------------------

function QuotationMock({ className }: { className?: string }) {
  const items = [
    ["Candid photography · 3 days", "₹1,20,000"],
    ["Cinematic film + teaser", "₹85,000"],
    ["Drone coverage", "₹25,000"],
    ["Premium album · 40 pages", "₹41,186"],
  ];
  return (
    <AppWindow
      title="Quotations"
      label="Quotation builder"
      className={className}
    >
      <Heading
        title="Quote · Nikita & Varun"
        action={<Chip tone="violet">Draft</Chip>}
      />
      <ul className="space-y-1.5 text-[11px]">
        {items.map(([name, price]) => (
          <li
            key={name}
            className="flex justify-between gap-2 border-b border-dashed border-neutral-100 pb-1.5"
          >
            <span className="truncate text-neutral-700">{name}</span>
            <span className="font-medium tabular-nums">{price}</span>
          </li>
        ))}
      </ul>
      <div className="mt-2 space-y-0.5 text-[10px] text-neutral-500">
        <p className="flex justify-between">
          <span>Subtotal</span>
          <span className="tabular-nums">₹2,71,186</span>
        </p>
        <p className="flex justify-between">
          <span>GST 18%</span>
          <span className="tabular-nums">₹48,814</span>
        </p>
      </div>
      <div className="mt-2 flex items-center justify-between rounded-lg bg-neutral-950 px-3 py-2 text-white">
        <span className="text-[11px]">Total</span>
        <span className="text-sm font-semibold tabular-nums">₹3,20,000</span>
      </div>
    </AppWindow>
  );
}

function ClientPortalMock({ className }: { className?: string }) {
  return (
    <AppWindow
      title="Client portal"
      label="Client portal with schedule, contract and client requests"
      className={className}
    >
      <div className="flex items-center gap-2">
        <Avatar name="Meera Kunal" index={4} className="ring-0" />
        <div className="min-w-0 flex-1">
          <p className="truncate text-[12px] font-semibold">Meera & Kunal</p>
          <p className="truncate text-[10px] text-neutral-400">
            Your engagement · 22 Dec
          </p>
        </div>
        <Chip tone="neutral">PIN ••••</Chip>
      </div>
      <div className="mt-3 grid grid-cols-3 gap-1.5 text-center text-[10px]">
        {[
          ["Schedule", "green"],
          ["Quote", "green"],
          ["Contract", "amber"],
        ].map(([item, tone]) => (
          <span
            key={item}
            className={cn("rounded-md py-1.5 font-medium", TONES[tone as Tone])}
          >
            {item}
          </span>
        ))}
      </div>
      <div className="mt-3 space-y-2 text-[11px]">
        <p className="max-w-[85%] rounded-2xl rounded-bl-sm bg-neutral-100 px-3 py-2 text-neutral-800">
          Can we add a 30 min couple shoot at sunset?
        </p>
        <p className="ml-auto max-w-[85%] rounded-2xl rounded-br-sm bg-violet-600 px-3 py-2 text-white">
          Done! Added to your schedule at 5:30 pm.
        </p>
      </div>
    </AppWindow>
  );
}

function PostProductionBoardMock({ className }: { className?: string }) {
  const columns: { name: string; tone: Tone; cards: [string, string][] }[] = [
    {
      name: "Culling",
      tone: "neutral",
      cards: [
        ["Sangeet photos", "Neha K"],
        ["Haldi photos", "Riya P"],
      ],
    },
    {
      name: "Editing",
      tone: "amber",
      cards: [
        ["Wedding film", "Kabir M"],
        ["Colour grade", "Arjun S"],
      ],
    },
    { name: "Review", tone: "violet", cards: [["Teaser 60s", "Kabir M"]] },
  ];
  return (
    <AppWindow
      title="Post production"
      label="Post production board"
      className={className}
    >
      <div className="grid h-full grid-cols-3 gap-2">
        {columns.map((column) => (
          <div key={column.name} className="rounded-lg bg-neutral-50 p-1.5">
            <div className="mb-1.5 flex items-center justify-between px-1">
              <Chip tone={column.tone}>{column.name}</Chip>
              <span className="text-[10px] text-neutral-400">
                {column.cards.length}
              </span>
            </div>
            <div className="space-y-1.5">
              {column.cards.map(([task, owner], i) => (
                <div
                  key={task}
                  className="rounded-md bg-white p-2 shadow-sm ring-1 ring-black/5"
                >
                  <p className="text-[10px] leading-tight font-medium">
                    {task}
                  </p>
                  <div className="mt-1.5 flex items-center justify-between">
                    <span className="text-[9px] text-neutral-400">Ananya</span>
                    <Avatar
                      name={owner}
                      index={i + 1}
                      className="size-4 text-[7px] ring-0"
                    />
                  </div>
                </div>
              ))}
            </div>
          </div>
        ))}
      </div>
    </AppWindow>
  );
}

function FinancesMock({ className }: { className?: string }) {
  const months = [
    ["Jul", 38, 20],
    ["Aug", 52, 24],
    ["Sep", 44, 22],
    ["Oct", 70, 30],
    ["Nov", 88, 34],
    ["Dec", 64, 28],
  ] as const;
  return (
    <AppWindow
      title="Finances"
      label="Finances dashboard"
      className={className}
    >
      <div className="grid grid-cols-3 gap-1.5">
        {[
          ["Received", "₹8.4L", "text-emerald-600"],
          ["Due", "₹3.1L", "text-amber-600"],
          ["Profit", "₹5.2L", "text-neutral-900"],
        ].map(([label, value, color]) => (
          <div key={label} className="rounded-lg bg-neutral-50 p-2">
            <p className="text-[9px] text-neutral-400">{label}</p>
            <p className={cn("text-sm font-semibold", color)}>{value}</p>
          </div>
        ))}
      </div>
      <div className="mt-3 flex h-[55%] items-end gap-2">
        {months.map(([month, income, expense]) => (
          <div key={month} className="flex h-full flex-1 flex-col items-center">
            <div className="flex w-full flex-1 items-end justify-center gap-0.5">
              <span
                className="w-1/3 rounded-t bg-violet-500"
                style={{ height: `${income}%` }}
              />
              <span
                className="w-1/3 rounded-t bg-violet-200"
                style={{ height: `${expense}%` }}
              />
            </div>
            <span className="mt-1 text-[9px] text-neutral-400">{month}</span>
          </div>
        ))}
      </div>
    </AppWindow>
  );
}

function TeamMock({ className }: { className?: string }) {
  const members = [
    ["Arjun Shinde", "Lead photographer", "violet"],
    ["Kabir Mehta", "Cinematographer", "blue"],
    ["Neha Kulkarni", "Photo editor", "amber"],
    ["Riya Pawar", "Assistant", "neutral"],
  ] as const;
  return (
    <AppWindow
      title="Team"
      label="Team members and roles"
      className={className}
    >
      <Heading
        title="Team"
        action={
          <PrimaryButton>
            <Plus className="size-3" aria-hidden />
            Invite
          </PrimaryButton>
        }
      />
      <ul className="space-y-1.5">
        {members.map(([name, role, tone], i) => (
          <li
            key={name}
            className="flex items-center gap-2 rounded-lg px-2 py-1.5 ring-1 ring-neutral-100"
          >
            <Avatar name={name} index={i} className="ring-0" />
            <span className="min-w-0 flex-1 truncate text-[11px] font-medium">
              {name}
            </span>
            <Chip tone={tone}>{role}</Chip>
          </li>
        ))}
      </ul>
    </AppWindow>
  );
}

function DataBackupMock({ className }: { className?: string }) {
  const records = [
    ["Ananya & Rohan", "HDD-04 · Google Drive", "412 GB", 2],
    ["Kavya & Aditya", "HDD-03 · Dropbox", "186 GB", 2],
    ["Sharma family", "HDD-03", "24 GB", 1],
    ["Isha's baby shoot", "HDD-02 · Google Drive", "38 GB", 2],
  ] as const;
  return (
    <AppWindow
      title="Data"
      label="Data backup records for each project"
      className={className}
    >
      <Heading title="Data backup" />
      <ul className="space-y-1.5">
        {records.map(([name, where, size, copies]) => (
          <li
            key={name}
            className="flex items-center gap-2 rounded-lg px-2 py-1.5 ring-1 ring-neutral-100"
          >
            <HardDrive
              className="size-4 shrink-0 text-neutral-400"
              aria-hidden
            />
            <div className="min-w-0 flex-1">
              <p className="truncate text-[11px] font-medium">{name}</p>
              <p className="truncate text-[10px] text-neutral-400">{where}</p>
            </div>
            <span className="text-[10px] text-neutral-500 tabular-nums">
              {size}
            </span>
            <Chip tone={copies > 1 ? "green" : "amber"}>
              {copies} {copies > 1 ? "copies" : "copy"}
            </Chip>
          </li>
        ))}
      </ul>
    </AppWindow>
  );
}

export const FEATURE_MOCKS: Record<
  string,
  (props: { className?: string }) => ReactNode
> = {
  Quotations: QuotationMock,
  "Client portal & requests": ClientPortalMock,
  "Post production": PostProductionBoardMock,
  Finances: FinancesMock,
  Team: TeamMock,
  "Data backup": DataBackupMock,
};

// ---------------------------------------------------------------------------
// Closing panel
// ---------------------------------------------------------------------------

const SIDEBAR_ITEMS: { icon: LucideIcon; label: string }[] = [
  { icon: LayoutDashboard, label: "Dashboard" },
  { icon: UserRound, label: "Enquiries" },
  { icon: Calendar, label: "Projects" },
  { icon: Send, label: "Crew" },
  { icon: Sparkles, label: "Post production" },
  { icon: HardDrive, label: "Data" },
];

export function DashboardMock({ className }: { className?: string }) {
  return (
    <div
      role="img"
      aria-label="P4U Studio dashboard"
      className={cn(
        "flex overflow-hidden rounded-2xl bg-white text-left text-neutral-900 shadow-[0_24px_64px_-24px_rgba(0,0,0,0.35)] ring-1 ring-black/5 select-none",
        className,
      )}
    >
      <aside className="hidden w-[24%] shrink-0 flex-col gap-0.5 bg-[#1c1830] p-3 text-white/70 sm:flex">
        <p className="mb-3 flex items-center gap-1.5 text-[11px] font-semibold text-white">
          <span className="flex size-5 items-center justify-center rounded-md bg-violet-500 text-[9px]">
            P4U
          </span>
          Studio
        </p>
        {SIDEBAR_ITEMS.map((item, i) => (
          <span
            key={item.label}
            className={cn(
              "flex items-center gap-1.5 truncate rounded-md px-2 py-1.5 text-[10px]",
              i === 0 && "bg-white/10 text-white",
            )}
          >
            <item.icon className="size-3 shrink-0" aria-hidden />
            {item.label}
          </span>
        ))}
      </aside>
      <div className="min-w-0 flex-1 p-4">
        <p className="text-[10px] text-neutral-400">Tuesday, 1 December</p>
        <p className="text-sm font-semibold">Good afternoon, Arjun</p>
        <div className="mt-3 grid grid-cols-3 gap-2">
          {[
            ["Received", "₹8.4L", "text-emerald-600"],
            ["Balance due", "₹3.1L", "text-amber-600"],
            ["Weddings booked", "14", "text-neutral-900"],
          ].map(([label, value, color]) => (
            <div key={label} className="rounded-lg p-2 ring-1 ring-neutral-100">
              <p className="truncate text-[9px] text-neutral-400">{label}</p>
              <p className={cn("text-base font-semibold", color)}>{value}</p>
            </div>
          ))}
        </div>
        <div className="mt-3 rounded-lg p-2.5 ring-1 ring-neutral-100">
          <p className="text-[10px] font-medium">Enquiry pipeline</p>
          <div className="mt-2 flex h-2 overflow-hidden rounded-full">
            <span className="w-[30%] bg-violet-500" />
            <span className="w-[25%] bg-amber-400" />
            <span className="w-[20%] bg-sky-400" />
            <span className="w-[25%] bg-emerald-500" />
          </div>
          <div className="mt-1.5 flex flex-wrap gap-x-2 text-[9px] text-neutral-500">
            <span>● New 11</span>
            <span>● Quote sent 9</span>
            <span>● Following up 7</span>
            <span>● Booked 9</span>
          </div>
        </div>
        <div className="mt-3 space-y-1.5">
          <p className="text-[10px] font-medium">Needs your action</p>
          {[["Collect ₹1,28,000 from Ananya & Rohan", "Due 5 Feb", "rose"]].map(
            ([task, when, tone]) => (
              <div
                key={task}
                className="flex items-center gap-2 rounded-lg px-2.5 py-1.5 ring-1 ring-neutral-100"
              >
                <span className="min-w-0 flex-1 truncate text-[10px]">
                  {task}
                </span>
                <Chip tone={tone as Tone}>{when}</Chip>
              </div>
            ),
          )}
        </div>
        <div className="mt-3 rounded-lg bg-[#1c1830] p-2.5 text-white">
          <p className="text-[10px] font-medium">This week</p>
          <div className="mt-2 grid grid-cols-6 gap-1 text-center text-[9px]">
            {["Mon", "Tue", "Wed", "Thu", "Fri", "Sat"].map((day, i) => (
              <span
                key={day}
                className={cn(
                  "rounded-md py-1",
                  i === 2 ? "bg-white text-neutral-900" : "bg-white/10",
                )}
              >
                {day}
                <span className="mt-0.5 block text-[8px] opacity-60">
                  {[1, 2, 3, 0, 1, 2][i]}{" "}
                  {[1, 2, 3, 0, 1, 2][i] === 1 ? "shoot" : "shoots"}
                </span>
              </span>
            ))}
          </div>
        </div>
      </div>
    </div>
  );
}
