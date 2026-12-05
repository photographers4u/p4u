import type { StaffActivityAction } from "@/server/db/schema/staff-activity";

/** Past-tense phrase for the activity feed: "{name} {phrase} {photographer}". */
export const STAFF_ACTIVITY_PHRASES: Record<StaffActivityAction, string> = {
  photographer_created: "onboarded",
  photographer_approved: "approved",
  photographer_rejected: "rejected",
  photographer_on_hold: "put on hold",
  photographer_featured: "featured",
  photographer_unfeatured: "removed from featured",
  photographer_profile_edited: "edited the profile of",
  photographer_avatar_updated: "changed the photo of",
  photographer_contact_updated: "updated contact details of",
  photographer_specialities_updated: "updated specialities of",
  photographer_portfolio_updated: "updated the portfolio of",
};

/** Phrase on a photographer's own page: "{name} {phrase}". */
export const STAFF_ACTIVITY_SELF_PHRASES: Record<StaffActivityAction, string> =
  {
    photographer_created: "onboarded this photographer",
    photographer_approved: "approved this profile",
    photographer_rejected: "rejected this profile",
    photographer_on_hold: "put this profile on hold",
    photographer_featured: "featured this profile",
    photographer_unfeatured: "removed this profile from featured",
    photographer_profile_edited: "edited the profile",
    photographer_avatar_updated: "changed the profile photo",
    photographer_contact_updated: "updated contact details",
    photographer_specialities_updated: "updated specialities",
    photographer_portfolio_updated: "updated the portfolio",
  };

/** Every kind of profile edit, grouped as "Edits" in the matrix. */
export const STAFF_EDIT_ACTIONS: StaffActivityAction[] = [
  "photographer_profile_edited",
  "photographer_avatar_updated",
  "photographer_contact_updated",
  "photographer_specialities_updated",
  "photographer_portfolio_updated",
];

export type StaffActivityTone =
  | "onboard"
  | "approve"
  | "reject"
  | "hold"
  | "feature"
  | "edit";

export function getStaffActivityTone(
  action: StaffActivityAction,
): StaffActivityTone {
  switch (action) {
    case "photographer_created":
      return "onboard";
    case "photographer_approved":
      return "approve";
    case "photographer_rejected":
      return "reject";
    case "photographer_on_hold":
      return "hold";
    case "photographer_featured":
    case "photographer_unfeatured":
      return "feature";
    default:
      return "edit";
  }
}

export const STAFF_ROLE_LABELS: Record<string, string> = {
  admin: "Admin",
  sales: "Sales",
};
