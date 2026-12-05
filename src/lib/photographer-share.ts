import { siteConfig } from "@/config/site";
import { isOwnMediaUrl, mediaVariantUrl } from "@/lib/media-url";
import { formatPhotographerCountry } from "@/lib/photographer-presentation";

type ShareablePhotographer = {
  name: string | null;
  bio: string | null;
  locationCity: string | null;
  locationCountry: string | null;
  experienceYears: string | null;
  specialities: Array<{ name: string; startingPrice: number }>;
};

// Names are stored as typed ("alwin wilson"); only fix words that are
// entirely lowercase so names like "McAllister" or "DSouza" are left alone.
export function formatDisplayName(name: string | null | undefined) {
  const trimmed = name?.trim();

  if (!trimmed) {
    return "Photographer";
  }

  return trimmed
    .split(/\s+/)
    .map((word) =>
      word === word.toLowerCase()
        ? `${word.charAt(0).toUpperCase()}${word.slice(1)}`
        : word,
    )
    .join(" ");
}

export function formatShareLocation(photographer: {
  locationCity: string | null;
  locationCountry: string | null;
}) {
  const country = photographer.locationCountry?.trim()
    ? formatPhotographerCountry(photographer.locationCountry)
    : null;
  const city = photographer.locationCity?.trim() || null;

  if (city && country) {
    return `${city}, ${country}`;
  }

  return city ?? country;
}

export function getLowestStartingPrice(
  specialities: Array<{ startingPrice: number }>,
) {
  const prices = specialities
    .map((speciality) => speciality.startingPrice)
    .filter((price) => Number.isFinite(price) && price > 0);

  return prices.length > 0 ? Math.min(...prices) : null;
}

export function formatInr(price: number) {
  return `₹${price.toLocaleString("en-IN")}`;
}

function toSentence(text: string) {
  const trimmed = text.trim().replace(/\s+/g, " ");
  const capitalised = `${trimmed.charAt(0).toUpperCase()}${trimmed.slice(1)}`;

  return /[.!?]$/.test(capitalised) ? capitalised : `${capitalised}.`;
}

function truncateAtWord(text: string, maxLength: number) {
  if (text.length <= maxLength) {
    return text;
  }

  const cut = text.slice(0, maxLength - 1);
  const lastSpace = cut.lastIndexOf(" ");

  return `${(lastSpace > maxLength * 0.6 ? cut.slice(0, lastSpace) : cut).replace(/[\s,.;:]+$/, "")}…`;
}

// Builds a link-preview / search-snippet description that always carries
// photographer-specific facts, even when the bio is a single word.
export function buildPhotographerShareDescription(
  photographer: ShareablePhotographer,
  maxLength = 200,
) {
  const hasName = Boolean(photographer.name?.trim());
  const name = formatDisplayName(photographer.name);
  const location = formatShareLocation(photographer);
  const lead = hasName ? `${name}, photographer` : "Photographer";
  const parts: string[] = [location ? `${lead} in ${location}.` : `${lead}.`];

  const bio = photographer.bio?.trim();
  if (bio) {
    parts.push(toSentence(truncateAtWord(bio, 110)));
  }

  const specialityNames = photographer.specialities
    .slice(0, 3)
    .map((speciality) => speciality.name);
  const lowestPrice = getLowestStartingPrice(photographer.specialities);

  if (specialityNames.length > 0) {
    parts.push(
      `${specialityNames.join(", ")}${lowestPrice ? ` from ${formatInr(lowestPrice)}` : ""}.`,
    );
  }

  const years = Number.parseInt(photographer.experienceYears ?? "", 10);
  if (Number.isFinite(years) && years > 0) {
    parts.push(`${years}+ ${years === 1 ? "year" : "years"} experience.`);
  }

  parts.push(`View portfolio & book on ${siteConfig.name}.`);

  return truncateAtWord(parts.join(" "), maxLength);
}

// ImageKit can resize and re-encode on the fly; our GCS images have a 640px
// copy stored next to them (big enough for every preview size we use).
// Other hosts are returned as-is.
export function getResizedImageUrl(
  url: string,
  { width, height }: { width: number; height: number },
) {
  if (isOwnMediaUrl(url)) return mediaVariantUrl(url);

  try {
    const parsed = new URL(url);

    if (parsed.hostname !== "ik.imagekit.io") {
      return url;
    }

    parsed.searchParams.set(
      "tr",
      `w-${width},h-${height},c-maintain_ratio,fo-auto,f-jpg,q-75`,
    );

    return parsed.toString();
  } catch {
    return url;
  }
}
