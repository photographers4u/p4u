/**
 * "How it works" videos in P4U Studio.
 *
 * To add a video, paste its YouTube link into `videoUrl`. Any normal link
 * works: youtube.com/watch?v=…, youtu.be/…, youtube.com/shorts/… or an
 * embed link. Leave it null to show the "coming soon" placeholder.
 */

export type HowItWorksTopic = {
  slug: string;
  title: string;
  description: string;
  videoUrl: string | null;
  /** Where the feature lives, for the "Open" button. */
  href: string;
};

export const HOW_IT_WORKS_TOPICS: HowItWorksTopic[] = [
  {
    slug: "getting-started",
    title: "Getting started",
    description: "A quick tour of P4U Studio and how everything fits together.",
    videoUrl: null,
    href: "/studio",
  },
  {
    slug: "enquiries",
    title: "Enquiries",
    description:
      "Capture leads from your landing page and P4U profile, then book them.",
    videoUrl: null,
    href: "/studio/enquiries",
  },
  {
    slug: "projects",
    title: "Projects",
    description:
      "Create a project and fill in the overview and client details.",
    videoUrl: null,
    href: "/studio/projects",
  },
  {
    slug: "schedule",
    title: "Schedule",
    description: "Add events, plan crew sizes and extra services for each day.",
    videoUrl: null,
    href: "/studio/projects",
  },
  {
    slug: "quote",
    title: "Quote",
    description: "Upload the quote you sent and share it on the client portal.",
    videoUrl: null,
    href: "/studio/projects",
  },
  {
    slug: "deliverables",
    title: "Deliverables",
    description: "List what you'll deliver, using packages to save time.",
    videoUrl: null,
    href: "/studio/projects",
  },
  {
    slug: "payments",
    title: "Payments",
    description: "Set the total and tax, plan instalments and record payments.",
    videoUrl: null,
    href: "/studio/projects",
  },
  {
    slug: "team",
    title: "Team",
    description: "Show your client who's working on their project.",
    videoUrl: null,
    href: "/studio/projects",
  },
  {
    slug: "contract",
    title: "Contract & client portal",
    description:
      "Share the portal link and PIN, and get the contract signed online.",
    videoUrl: null,
    href: "/studio/projects",
  },
  {
    slug: "crew-scheduling",
    title: "Crew scheduling",
    description: "See every event in one calendar and assign crew.",
    videoUrl: null,
    href: "/studio/schedule",
  },
  {
    slug: "finances",
    title: "Finances",
    description: "Track money in and out across all your projects.",
    videoUrl: null,
    href: "/studio/finances",
  },
];

/** YouTube link -> video id, or null if it isn't a YouTube link. */
export function getYouTubeId(url: string | null) {
  if (!url) return null;
  try {
    const parsed = new URL(url.trim());
    const host = parsed.hostname.replace(/^www\.|^m\./, "");
    let id: string | null = null;
    if (host === "youtu.be") id = parsed.pathname.slice(1);
    else if (host === "youtube.com" || host === "youtube-nocookie.com") {
      id =
        parsed.searchParams.get("v") ??
        parsed.pathname.match(/^\/(?:embed|shorts|live)\/([^/?#]+)/)?.[1] ??
        null;
    }
    return id && /^[\w-]{11}$/.test(id) ? id : null;
  } catch {
    return null;
  }
}
