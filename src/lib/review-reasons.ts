/**
 * One-click reasons for holding or rejecting a photographer. The photographer
 * reads the reason (email and in-app), so each one says what to fix. Reviewers
 * can pick several and edit the text before sending.
 */
export const HOLD_REASON_PRESETS = [
  {
    key: "unreachable",
    label: "Couldn't reach by phone",
    text: "We tried calling the number on your profile but couldn't reach you. Please check it is correct and reply to this email so we can verify your profile.",
  },
  {
    key: "portfolio",
    label: "Needs more portfolio photos",
    text: "Please add at least 6 of your best photos to your portfolio so clients can see your style.",
  },
  {
    key: "photo",
    label: "Profile photo unclear",
    text: "Please upload a clear profile photo of yourself or your studio logo.",
  },
  {
    key: "bio",
    label: "Bio too short",
    text: "Please expand your bio: tell clients about your style, experience and the kinds of shoots you do.",
  },
  {
    key: "pricing",
    label: "Prices missing",
    text: "Please add starting prices for the specialities you offer.",
  },
] as const;

export const REJECT_REASON_PRESETS = [
  {
    key: "not_own_work",
    label: "Portfolio not own work",
    text: "The portfolio appears to include photos that are not your own work. We can only list photographers showing their own photography.",
  },
  {
    key: "duplicate",
    label: "Duplicate profile",
    text: "You already have a profile on Photographers4U, so we've closed this duplicate.",
  },
  {
    key: "not_photographer",
    label: "Not a photography service",
    text: "Photographers4U lists photography and videography services only, and this profile doesn't offer one.",
  },
  {
    key: "quality",
    label: "Portfolio below standard",
    text: "Your portfolio doesn't yet meet the quality standard for listing. You're welcome to apply again with your strongest recent work.",
  },
  {
    key: "unverifiable",
    label: "Couldn't verify identity",
    text: "We couldn't verify that you are the photographer behind this profile.",
  },
] as const;

export type ReviewReasonPreset = {
  key: string;
  label: string;
  text: string;
};
