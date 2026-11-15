/**
 * Phone helpers shared by the client (forms) and server (auth, WhatsApp).
 *
 * Phone numbers are stored in E.164 (`+919876543210`). We currently onboard
 * Indian mobile numbers only; widen `INDIAN_MOBILE_E164` to add countries.
 */

export const DEFAULT_COUNTRY_CODE = "+91";

const INDIAN_MOBILE_E164 = /^\+91[6-9]\d{9}$/;

/**
 * Normalises whatever the user typed ("98765 43210", "+91-98765-43210",
 * "09876543210") into E.164, or returns null if it isn't a valid mobile.
 */
export function normalizePhoneNumber(input: string): string | null {
  let digits = input.replace(/[^\d+]/g, "");

  if (digits.startsWith("+")) {
    digits = `+${digits.slice(1).replace(/\D/g, "")}`;
  } else {
    digits = digits.replace(/^0+/, "");
    if (digits.length === 12 && digits.startsWith("91")) {
      digits = `+${digits}`;
    } else {
      digits = `${DEFAULT_COUNTRY_CODE}${digits}`;
    }
  }

  return isValidPhoneNumber(digits) ? digits : null;
}

export function isValidPhoneNumber(e164: string) {
  return INDIAN_MOBILE_E164.test(e164);
}

/** `+919876543210` -> `+91 98765 43210` */
export function formatPhoneNumber(e164: string | null | undefined) {
  if (!e164) return "";
  const match = /^\+91(\d{5})(\d{5})$/.exec(e164);
  return match ? `+91 ${match[1]} ${match[2]}` : e164;
}

/**
 * better-auth requires an email on every user, so phone-only sign-ups get a
 * placeholder on a reserved `.invalid` domain (RFC 2606) that can never
 * receive mail. Use `getContactEmail` before showing or emailing an address.
 */
export const PHONE_PLACEHOLDER_EMAIL_DOMAIN = "phone.photographers4u.invalid";

export function getPhonePlaceholderEmail(e164: string) {
  return `${e164.replace(/\D/g, "")}@${PHONE_PLACEHOLDER_EMAIL_DOMAIN}`;
}

export function isPhonePlaceholderEmail(email: string | null | undefined) {
  return Boolean(
    email?.toLowerCase().endsWith(`@${PHONE_PLACEHOLDER_EMAIL_DOMAIN}`),
  );
}

/** The user's real email, or "" when they only have a phone placeholder. */
export function getContactEmail(email: string | null | undefined) {
  return email && !isPhonePlaceholderEmail(email) ? email : "";
}

/**
 * Name given to accounts created by phone sign-up until the person tells us
 * their real one (the sign-in flow asks right after verification).
 */
export const PHONE_SIGNUP_PLACEHOLDER_NAME = "New member";

export function needsDisplayName(name: string | null | undefined) {
  return !name?.trim() || name === PHONE_SIGNUP_PLACEHOLDER_NAME;
}
