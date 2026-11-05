import type {
  DeliveryBlock,
  DeliveryBlockType,
  DeliveryDesign,
  DeliveryFont,
  DeliveryStatus,
  DeliveryTheme,
} from "@/zod/schema/studio-delivery";

/** Client-safe helpers for deliverables pages (editor, preview, public page). */

export const DELIVERY_THEMES: Record<
  DeliveryTheme,
  { label: string; description: string; font: DeliveryFont; hue: number }
> = {
  classic: {
    label: "Classic",
    description: "Light and clean: cover photo, logo and soft link cards.",
    font: "sans",
    hue: 110,
  },
  noir: {
    label: "Noir",
    description: "Moody and cinematic: your photo full-bleed behind the links.",
    font: "serif",
    hue: 40,
  },
  heirloom: {
    label: "Heirloom",
    description: "Warm and editorial: framed photo, monogram, centred type.",
    font: "serif",
    hue: 35,
  },
};

export const deliveryFontLabels: Record<DeliveryFont, string> = {
  sans: "Sans serif",
  serif: "Serif",
  modern: "Modern",
};

export const deliveryStatusLabels: Record<DeliveryStatus, string> = {
  draft: "Draft",
  live: "Live",
  archived: "Archived",
};

export const deliveryStatusStyles: Record<DeliveryStatus, string> = {
  draft: "bg-slate-100 text-slate-600 ring-slate-500/15",
  live: "bg-emerald-50 text-emerald-700 ring-emerald-600/15",
  archived: "bg-amber-50 text-amber-700 ring-amber-600/15",
};

export const deliveryBlockLabels: Record<DeliveryBlockType, string> = {
  heading: "Heading",
  link: "Link",
  text: "Text",
  divider: "Divider",
};

export const DELIVERY_EMOJIS = [
  "🔗",
  "🎬",
  "🎞️",
  "📸",
  "🖼️",
  "📁",
  "💾",
  "💍",
  "💐",
  "🌼",
  "🪔",
  "🎉",
  "💃",
  "🥂",
  "🎶",
  "❤️",
  "✨",
  "📖",
  "🎁",
  "⬇️",
];

export function newBlockId() {
  return `b${Math.random().toString(36).slice(2, 10)}${Date.now().toString(36).slice(-4)}`;
}

export function createBlock(type: DeliveryBlockType): DeliveryBlock {
  const id = newBlockId();
  switch (type) {
    case "heading":
      return { id, type, enabled: true, level: 2, text: "" };
    case "link":
      return {
        id,
        type,
        enabled: true,
        emoji: null,
        label: "",
        url: "",
        description: null,
      };
    case "text":
      return { id, type, enabled: true, text: "" };
    case "divider":
      return { id, type, enabled: true };
  }
}

export function defaultDeliveryDesign(theme: DeliveryTheme): DeliveryDesign {
  return {
    avatarUrl: null,
    coverUrl: null,
    font: DELIVERY_THEMES[theme].font,
    hue: DELIVERY_THEMES[theme].hue,
  };
}

/** Blocks the visitor actually sees (hidden and unfinished ones dropped). */
export function visibleDeliveryBlocks(blocks: DeliveryBlock[]) {
  return blocks.filter((block) => {
    if (!block.enabled) return false;
    if (block.type === "link") return Boolean(block.url && block.label);
    if (block.type === "heading" || block.type === "text") {
      return Boolean(block.text);
    }
    return true;
  });
}

/** "Amit & Anagha" → "A&A", "Priya Sharma" → "PS". */
export function deliveryMonogram(name: string) {
  const parts = name
    .split(/\s+/)
    .map((part) => part.trim())
    .filter(Boolean);

  if (parts.includes("&")) {
    const index = parts.indexOf("&");
    const left = parts[index - 1]?.[0] ?? "";
    const right = parts[index + 1]?.[0] ?? "";
    if (left && right) return `${left}&${right}`.toUpperCase();
  }

  return parts
    .slice(0, 2)
    .map((part) => part[0])
    .join("")
    .toUpperCase();
}

export function deliveryPath(slug: string) {
  return `/d/${slug}`;
}

/** httpOnly cookie that remembers a correct password for one page. */
export function deliveryUnlockCookieName(slug: string) {
  return `p4u_dl_${slug}`;
}
