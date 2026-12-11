/**
 * Copy and settings for the P4U Studio sales page (/p4u-studio) and the
 * pricing page. Kept here so wording can change without touching layout.
 */

/** Where every "start" CTA sends visitors: WhatsApp OTP sign-up. */
export const START_HREF = "/become-a-photographer";
export const DEMO_HREF = "/contact";
export const LOGIN_HREF = "/login";

/** The made-up studio shown in the booking-page mockups. */
export const SAMPLE_STUDIO = {
  name: "Sunlit Frames",
  slug: "sunlitframes",
  city: "Pune",
  instagram: "@sunlitframes",
  headline: "Let's capture your story",
  cover: "/hero-images/10038.jpg",
} as const;

export type Step = { title: string; description: string };

export const STEPS: [Step, Step, Step] = [
  {
    title: "A client fills your page",
    description:
      "They tap the link in your Instagram bio and send their shoot type, date, venue and budget. It lands in Studio as a new enquiry, tagged with where it came from.",
  },
  {
    title: "You send a quotation on WhatsApp",
    description:
      "Build the quote from your saved rates and send the link on WhatsApp. Your client can open it, accept it or ask for changes.",
  },
  {
    title: "You follow up and book",
    description:
      "Studio reminds you who to call or message and when. When they say yes, the enquiry becomes a booked project with its schedule and payments.",
  },
];

/**
 * The 30-second screen recording (one lead: booking page → quotation →
 * booked project). The section stays hidden until `src` is set; put the file
 * in /public/marketing and fill in the paths.
 */
export const DEMO_VIDEO: { src: string; poster: string } | null = null;

/**
 * Proof numbers only show once they are big enough to help rather than hurt.
 * Counted live from the database.
 */
export const PROOF_MIN = { photographers: 50, leads: 100 } as const;

export type Testimonial = {
  quote: string;
  name: string;
  /** Studio or business name. */
  studio: string;
  city: string;
  /** Without the @. */
  instagram: string;
  /** Square photo in /public, optional. */
  photo?: string;
};

/**
 * Real testimonials only, with the photographer's permission. The block
 * stays hidden until there are three.
 */
export const TESTIMONIALS: Testimonial[] = [];

/** What P4U Studio does, listed under the plans. */
export const PLAN_INCLUDES = [
  "Booking page for your Instagram bio",
  "Enquiries with lead source tracking",
  "Quotations you share on WhatsApp",
  "Follow-up reminders",
  "Projects and client portal",
  "Crew scheduling",
  "Post production tracking",
  "Payments and finances",
  "Your whole team",
];

export type Faq = { question: string; answer: string };

export const FAQS: Faq[] = [
  {
    question: "Do I get a GST invoice?",
    answer:
      "Yes. Every subscription payment comes with a GST invoice that shows our GSTIN. Add your business GSTIN and it appears on the invoice too, so you can claim input tax credit.",
  },
  {
    question: "Who owns my client data?",
    answer:
      "You do. Your enquiries, clients and projects are your studio's records. We do not sell your data, you can download your schedule as a spreadsheet at any time, and if you close your account we remove your records from our active databases within 30 days.",
  },
  {
    question: "Can I cancel anytime?",
    answer:
      "Yes. Cancel from your settings or by messaging us, and you won't be charged again. Your studio keeps working until the end of the period you have already paid for.",
  },
  {
    question: "Do you support Hindi and Marathi?",
    answer:
      "The app is in English. Our team helps you on WhatsApp or phone in Hindi, Marathi or English.",
  },
];
