/**
 * Indian state and union territory names, so the region from any IP source
 * ("MH" from Vercel, "National Capital Territory of Delhi" from DB-IP) is
 * stored as one name that also matches the admin traffic map.
 */

/** ISO 3166-2:IN codes (plus older ones some providers still send). */
const STATE_CODES: Record<string, string> = {
  AN: "Andaman & Nicobar",
  AP: "Andhra Pradesh",
  AR: "Arunachal Pradesh",
  AS: "Assam",
  BR: "Bihar",
  CH: "Chandigarh",
  CG: "Chhattisgarh",
  CT: "Chhattisgarh",
  DH: "Dadra and Nagar Haveli and Daman and Diu",
  DN: "Dadra and Nagar Haveli and Daman and Diu",
  DD: "Dadra and Nagar Haveli and Daman and Diu",
  DL: "Delhi",
  GA: "Goa",
  GJ: "Gujarat",
  HR: "Haryana",
  HP: "Himachal Pradesh",
  JK: "Jammu & Kashmir",
  JH: "Jharkhand",
  KA: "Karnataka",
  KL: "Kerala",
  LA: "Ladakh",
  LD: "Lakshadweep",
  MP: "Madhya Pradesh",
  MH: "Maharashtra",
  MN: "Manipur",
  ML: "Meghalaya",
  MZ: "Mizoram",
  NL: "Nagaland",
  OD: "Odisha",
  OR: "Odisha",
  PY: "Puducherry",
  PB: "Punjab",
  RJ: "Rajasthan",
  SK: "Sikkim",
  TN: "Tamil Nadu",
  TG: "Telangana",
  TS: "Telangana",
  TR: "Tripura",
  UP: "Uttar Pradesh",
  UK: "Uttarakhand",
  UT: "Uttarakhand",
  WB: "West Bengal",
};

const CANONICAL = [...new Set(Object.values(STATE_CODES))];

function key(value: string) {
  return value
    .toLowerCase()
    .replace(/&/g, "and")
    .replace(/[^a-z]/g, "");
}

const BY_KEY = new Map<string, string>(
  CANONICAL.map((name) => [key(name), name]),
);

const ALIASES: Record<string, string> = {
  nationalcapitalterritoryofdelhi: "Delhi",
  nctofdelhi: "Delhi",
  newdelhi: "Delhi",
  orissa: "Odisha",
  pondicherry: "Puducherry",
  uttaranchal: "Uttarakhand",
  andamanandnicobarislands: "Andaman & Nicobar",
  dadraandnagarhaveli: "Dadra and Nagar Haveli and Daman and Diu",
  damananddiu: "Dadra and Nagar Haveli and Daman and Diu",
  jammuandkashmir: "Jammu & Kashmir",
};

/** The map's name for an Indian state given a code or any common spelling. */
export function normaliseIndianState(region: string | null): string | null {
  if (!region) return null;
  const trimmed = region.trim();
  const byCode = STATE_CODES[trimmed.toUpperCase()];
  if (byCode && trimmed.length <= 3) return byCode;
  const normalised = key(trimmed);
  return BY_KEY.get(normalised) ?? ALIASES[normalised] ?? trimmed;
}
