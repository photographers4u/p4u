/**
 * Who can do what inside a P4U Studio workspace. The owner can do
 * everything; team members get one access level, set by the owner in
 * Settings -> Team access. Every page and API checks the same map.
 */

export const studioAccessLevelValues = [
  "manager",
  "editor",
  "crew",
  "none",
] as const;

export type StudioAccessLevel = (typeof studioAccessLevelValues)[number];
/** The owner isn't a stored level; it comes from owning the studio. */
export type StudioRole = "owner" | Exclude<StudioAccessLevel, "none">;

export const studioPermissions = [
  /** Enquiries, quotes, projects, invoices, finances: running the business. */
  "studio.manage",
  /** Studio settings, payment details, packages, landing page. */
  "settings.manage",
  /** Add/remove people and change their access. */
  "team.manage",
  /** Plans & billing (Milestone E). */
  "billing.manage",
  /** Read projects (names, events, deliverables) without money details. */
  "projects.view",
  /** Post production tasks and client deliverables. */
  "production.manage",
  /** The crew schedule. */
  "schedule.view",
  /** Data backup records for shoots. */
  "data.manage",
] as const;

export type StudioPermission = (typeof studioPermissions)[number];

const ROLE_PERMISSIONS: Record<StudioRole, readonly StudioPermission[]> = {
  owner: studioPermissions,
  manager: [
    "studio.manage",
    "projects.view",
    "production.manage",
    "schedule.view",
    "data.manage",
  ],
  editor: [
    "projects.view",
    "production.manage",
    "schedule.view",
    "data.manage",
  ],
  crew: ["schedule.view", "data.manage"],
};

export function studioCan(
  role: StudioRole | null | undefined,
  permission: StudioPermission,
) {
  return role ? ROLE_PERMISSIONS[role].includes(permission) : false;
}

export const studioAccessLabels: Record<StudioAccessLevel, string> = {
  manager: "Manager",
  editor: "Editor",
  crew: "Crew",
  none: "No login",
};

export const studioAccessDescriptions: Record<StudioAccessLevel, string> = {
  manager:
    "Runs day to day: enquiries, quotes, projects, invoices and finances. Can't change settings, team or billing.",
  editor:
    "Post production and deliverables, plus the schedule. No money, no enquiries.",
  crew: "Sees the shoot schedule and fills in data backup. Nothing else.",
  none: "On your roster for scheduling, but can't log in.",
};

/** Where someone lands when they open /studio. */
export function studioHomeFor(role: StudioRole) {
  if (studioCan(role, "studio.manage")) return "/studio";
  if (studioCan(role, "production.manage")) return "/studio/post-production";
  return "/studio/schedule";
}

/** Cookie holding the studio a multi-studio user is working in. */
export const ACTIVE_STUDIO_COOKIE = "p4u_studio";
