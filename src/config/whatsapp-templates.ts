/**
 * WhatsApp message templates P4U sends through WaBridge.
 *
 * Each one must be created and approved on WaBridge/Meta (category UTILITY,
 * language English) under exactly this `name`, with this body. `{{n}}` are
 * filled from `variables`, in order. Until a template is approved, sends of
 * it are skipped (in-app and email still go out), so this file can list
 * templates before Meta approves them.
 *
 * Meta rejects bodies that start or end with a variable, so every body ends
 * with fixed text.
 */
export const WHATSAPP_TEMPLATES = {
  newEnquiry: {
    name: "p4u_new_enquiry",
    variables: ["client name", "shoot type", "event date", "client phone"],
    body: "New enquiry on Photographers4U 📸\n\n{{1}} wants to book you for {{2}} on {{3}}. Their number: {{4}}.\n\nOpen P4U Studio → Enquiries to reply and send a quote.",
  },
  enquiryReceived: {
    name: "p4u_enquiry_received",
    variables: ["client name", "studio name"],
    body: "Hi {{1}}, your enquiry has reached {{2}} on Photographers4U. They'll get back to you here soon.\n\nThank you for using Photographers4U.",
  },
  quoteSent: {
    name: "p4u_quote_sent",
    variables: ["client name", "studio name", "quote link"],
    body: "Hi {{1}}, {{2}} has sent you a quotation. View it and accept or ask for changes here: {{3}}\n\nSent via Photographers4U.",
  },
  contractSent: {
    name: "p4u_contract_sent",
    variables: ["client name", "studio name", "portal link"],
    body: "Hi {{1}}, {{2}} has shared your project portal with your contract, schedule and payments: {{3}}\n\nYour PIN will come in a separate message.",
  },
  galleryReady: {
    name: "p4u_gallery_ready",
    variables: ["client name", "studio name", "gallery link"],
    body: "Hi {{1}}, your photos from {{2}} are ready to view. Pick your favourites here: {{3}}\n\nSent via Photographers4U.",
  },
  selectionSubmitted: {
    name: "p4u_selection_submitted",
    variables: ["client name", "photo count"],
    body: "Your client {{1}} has picked {{2}} photos in their Contact Sheet.\n\nOpen P4U Studio to download the selected originals.",
  },
  finalsReady: {
    name: "p4u_finals_ready",
    variables: ["client name", "studio name", "gallery link"],
    body: "Hi {{1}}, your edited photos from {{2}} are ready to download: {{3}}\n\nSent via Photographers4U.",
  },
  reviewRequest: {
    name: "p4u_review_request",
    variables: ["client name", "studio name", "review link"],
    body: "Hi {{1}}, how was your experience with {{2}}? A short review helps other couples and families choose: {{3}}\n\nThank you!",
  },
  followUpDigest: {
    name: "p4u_followup_digest",
    variables: ["follow-up count", "overdue count"],
    body: "Good morning! You have {{1}} follow-ups today and {{2}} overdue in P4U Studio.\n\nOpen Follow-ups to call or message your leads.",
  },
  planPaymentFailed: {
    name: "p4u_plan_payment_failed",
    variables: ["plan name", "retry date"],
    body: "Your Photographers4U {{1}} payment didn't go through. We'll retry on {{2}}.\n\nUpdate your payment method in Studio → Plans & billing.",
  },
} as const;

export type WhatsAppTemplateKey = keyof typeof WHATSAPP_TEMPLATES;
