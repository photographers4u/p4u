import {
  CalendarDays,
  Database,
  FileText,
  Film,
  FolderOpen,
  Inbox,
  type LucideIcon,
  MessagesSquare,
  Users,
  Wallet,
} from "lucide-react";

/** Where every "start" CTA on the landing page sends visitors. */
export const START_HREF = "/become-a-photographer";
export const DEMO_HREF = "/contact";
export const LOGIN_HREF = "/login";

export type ProductApp = {
  icon: LucideIcon;
  title: string;
  description: string;
  href: string;
};

export const PRODUCT_APPS: ProductApp[] = [
  {
    icon: Inbox,
    title: "Enquiries & leads",
    description: "Capture leads from your landing page and P4U profile.",
    href: "#workflow",
  },
  {
    icon: FolderOpen,
    title: "Projects & client portal",
    description: "Schedule, quote, contract and payments for every shoot.",
    href: "#workflow",
  },
  {
    icon: CalendarDays,
    title: "Crew scheduling",
    description: "Every event in one calendar, with crew assigned.",
    href: "#workflow",
  },
  {
    icon: Film,
    title: "Post production",
    description: "Track editing tasks from import to final delivery.",
    href: "#features",
  },
];

export const PRODUCT_MORE: { label: string; href: string }[] = [
  { label: "Quotations", href: "#features" },
  { label: "Finances", href: "#features" },
  { label: "Team", href: "#features" },
  { label: "Client requests", href: "#features" },
  { label: "Data backup", href: "#features" },
];

export type WorkflowTab = {
  id: string;
  label: string;
  title: string;
  description: string;
  highlights: string[];
  placeholder: string;
};

export const WORKFLOW_TABS: WorkflowTab[] = [
  {
    id: "enquiries",
    label: "Enquiries",
    title: "Capture every enquiry in one place",
    description:
      "Leads from your studio landing page, your Photographers4U profile and the ones you add by hand all land in a single enquiry list. See where each one came from and turn it into a booked project in a click.",
    highlights: [
      "Studio landing page with enquiry form",
      "Lead source analytics",
      "Convert an enquiry into a project",
    ],
    placeholder: "UI · Enquiry flow (sources → capture → project)",
  },
  {
    id: "projects",
    label: "Projects",
    title: "Every shoot, organised end to end",
    description:
      "Each project holds the event schedule, quote, deliverables, team and contract. Share a client portal with a PIN so your client can review the quote and sign the contract online.",
    highlights: [
      "Events, crew sizes and extra services",
      "Quotes and deliverable packages",
      "Client portal with online contract signing",
    ],
    placeholder: "UI · Project overview",
  },
  {
    id: "payments",
    label: "Payments",
    title: "Know who has paid and what is due",
    description:
      "Set the project total and tax, plan instalments and record payments as they come in. Finances rolls every project up so you can see money in and out across the studio.",
    highlights: [
      "Instalment plans per project",
      "Payment records and invoices",
      "Studio-wide finances",
    ],
    placeholder: "UI · Payments tab",
  },
  {
    id: "crew",
    label: "Crew",
    title: "Plan your crew across every event",
    description:
      "See every booked event in a day, week or month calendar and assign photographers, videographers and assistants. Invite your team so everyone works from the same schedule.",
    highlights: [
      "Day, week and month calendar",
      "Assign crew to each event",
      "Team invites and roles",
    ],
    placeholder: "UI · Crew schedule calendar",
  },
];

export type FeatureCard = {
  icon: LucideIcon;
  title: string;
  description: string;
  placeholder: string;
};

export const FEATURE_CARDS: FeatureCard[] = [
  {
    icon: FileText,
    title: "Quotations",
    description:
      "Build quotes from your saved rates and packages, then share them for your client to accept.",
    placeholder: "UI · Quotation builder",
  },
  {
    icon: MessagesSquare,
    title: "Client portal & requests",
    description:
      "One link and PIN for your client to see the schedule, quote, contract and send you requests.",
    placeholder: "UI · Client portal",
  },
  {
    icon: Film,
    title: "Post production",
    description:
      "Import projects, add editing tasks and track each one from culling to final delivery.",
    placeholder: "UI · Post production board",
  },
  {
    icon: Wallet,
    title: "Finances",
    description:
      "Money in and out across every project, with filters for the month, quarter or year.",
    placeholder: "UI · Finances dashboard",
  },
  {
    icon: Users,
    title: "Team",
    description:
      "Add your crew, set their roles and show clients who is working on their project.",
    placeholder: "UI · Team members",
  },
  {
    icon: Database,
    title: "Data backup",
    description:
      "Keep a record of where every project's files are stored so nothing gets lost.",
    placeholder: "UI · Data backup records",
  },
];

export const HOW_IT_WORKS_STEPS: { title: string; description: string }[] = [
  {
    title: "Capture the enquiry",
    description:
      "Leads come in from your landing page and P4U profile, or you add them yourself.",
  },
  {
    title: "Book the project",
    description:
      "Send the quote, agree the schedule and get the contract signed on the client portal.",
  },
  {
    title: "Shoot with your crew",
    description:
      "Assign photographers to every event and keep the whole team on one calendar.",
  },
  {
    title: "Edit and deliver",
    description:
      "Track post production tasks, collect the final payment and hand over the work.",
  },
];
