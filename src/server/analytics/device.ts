import "server-only";

import { UAParser } from "ua-parser-js";
import type { SiteDevice, SiteDeviceType } from "@/server/db/schema";
import type { SiteAnalyticsClientInfo } from "@/zod/schema/site-analytics";

const BOT_PATTERN =
  /bot|crawl|spider|slurp|mediapartners|facebookexternalhit|embedly|preview|headless|lighthouse|pagespeed|pingdom|uptime|monitor|curl|wget|python-requests|python-urllib|axios|node-fetch|go-http-client|okhttp|java\/|httpclient|scrapy/i;

export function isBotUserAgent(userAgent: string | null) {
  return !userAgent || BOT_PATTERN.test(userAgent);
}

/**
 * Apple keeps the model out of the User-Agent, so iPhones and iPads are
 * narrowed down by their screen in CSS points (portrait) and pixel ratio.
 * Models that share a screen are listed together.
 */
const APPLE_SCREENS: Record<string, string> = {
  // iPhone
  "320x568@2": "iPhone SE (1st gen) / 5s",
  "375x667@2": "iPhone SE (2nd/3rd gen) / 6s / 7 / 8",
  "414x736@3": "iPhone 6s Plus / 7 Plus / 8 Plus",
  "375x812@3": "iPhone X / XS / 11 Pro / 12 mini / 13 mini",
  "414x896@2": "iPhone XR / 11",
  "414x896@3": "iPhone XS Max / 11 Pro Max",
  "390x844@3": "iPhone 12 / 12 Pro / 13 / 13 Pro / 14 / 16e",
  "428x926@3": "iPhone 12 Pro Max / 13 Pro Max / 14 Plus",
  "393x852@3": "iPhone 14 Pro / 15 / 15 Pro / 16",
  "430x932@3": "iPhone 14 Pro Max / 15 Plus / 15 Pro Max / 16 Plus",
  "402x874@3": "iPhone 16 Pro / 17 / 17 Pro",
  "420x912@3": "iPhone Air",
  "440x956@3": "iPhone 16 Pro Max / 17 Pro Max",
  // iPad
  "768x1024@2": "iPad (5th/6th gen) / iPad mini (5th gen) / iPad Air (2nd gen)",
  "744x1133@2": "iPad mini (6th/7th gen)",
  "810x1080@2": "iPad (7th-9th gen)",
  "820x1180@2": "iPad (10th gen / A16) / iPad Air 11-inch",
  "834x1112@2": "iPad Air (3rd gen) / iPad Pro 10.5-inch",
  "834x1194@2": "iPad Pro 11-inch (1st-4th gen)",
  "834x1210@2": "iPad Pro 11-inch (M4)",
  "1024x1366@2": "iPad Pro 12.9-inch / iPad Air 13-inch",
  "1032x1376@2": "iPad Pro 13-inch (M4)",
};

function appleModelFromScreen(client: SiteAnalyticsClientInfo) {
  const short = Math.min(client.screenWidth, client.screenHeight);
  const long = Math.max(client.screenWidth, client.screenHeight);
  const ratio = Math.round(client.pixelRatio);
  return APPLE_SCREENS[`${short}x${long}@${ratio}`] ?? null;
}

function majorVersion(version: string | null | undefined) {
  const major = Number.parseInt(version ?? "", 10);
  return Number.isFinite(major) ? major : null;
}

function normaliseOs(name: string | undefined) {
  switch (name) {
    case "Mac OS":
      return "macOS";
    case "Chromium OS":
    case "Chrome OS":
      return "ChromeOS";
    default:
      return name ?? null;
  }
}

function normaliseType(type: string | undefined): SiteDeviceType | null {
  if (type === "mobile") return "mobile";
  if (type === "tablet") return "tablet";
  if (type === "smarttv" || type === "console" || type === "wearable")
    return "other";
  return null;
}

/** Reduced Chrome UAs say "Android 10; K": the model is a placeholder. */
function isPlaceholderModel(model: string | undefined | null) {
  return !model || model === "K" || model.length < 2;
}

export function parseDevice(
  userAgent: string,
  client: SiteAnalyticsClientInfo,
): SiteDevice {
  const parsed = new UAParser(userAgent).getResult();
  const hints = client.hints;

  let os = normaliseOs(parsed.os.name);
  let osVersion = parsed.os.version ?? null;
  let type = normaliseType(parsed.device.type);
  let vendor = parsed.device.vendor ?? null;
  let model = isPlaceholderModel(parsed.device.model)
    ? null
    : (parsed.device.model ?? null);
  let modelIsEstimate = false;

  // iPadOS Safari asks for desktop sites and claims to be a Mac. A "Mac"
  // with a touch screen is an iPad.
  if (os === "macOS" && client.maxTouchPoints > 1) {
    os = "iPadOS";
    type = "tablet";
    vendor = "Apple";
    osVersion = null;
  }

  if (os === "iOS" && type === "tablet") os = "iPadOS";

  // Safari's own version follows the OS. Use it when the UA's OS version is
  // frozen (18.6 since iOS 26) or missing (iPadOS in desktop mode).
  if ((os === "iOS" || os === "iPadOS") && parsed.browser.name) {
    const browserMajor = majorVersion(parsed.browser.version);
    if (
      /Safari/.test(parsed.browser.name) &&
      browserMajor !== null &&
      (browserMajor >= 26 || osVersion === null)
    ) {
      osVersion = parsed.browser.version ?? osVersion;
    }
  }

  if (os === "iOS" || os === "iPadOS") {
    vendor = "Apple";
    const estimate = appleModelFromScreen(client);
    if (estimate) {
      model = estimate;
      modelIsEstimate = true;
    } else {
      model = os === "iOS" ? "iPhone" : "iPad";
      modelIsEstimate = true;
    }
    if (!type) type = os === "iOS" ? "mobile" : "tablet";
  }

  // User-Agent Client Hints (Chromium browsers) carry what the reduced UA
  // string hides: the real Android model and the real OS version.
  if (hints) {
    if (hints.model && !isPlaceholderModel(hints.model)) {
      model = hints.model;
      modelIsEstimate = false;
      if (!vendor && os === "Android") {
        // Let ua-parser match the model code to a brand ("SM-" -> Samsung).
        const probe = new UAParser(
          `Mozilla/5.0 (Linux; Android 14; ${hints.model}) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/120.0 Mobile Safari/537.36`,
        ).getDevice();
        vendor = probe.vendor ?? null;
      }
    }

    if (hints.platformVersion) {
      if (os === "Windows") {
        // "Windows NT 10.0" covers both; platformVersion 13+ means Windows 11.
        const major = majorVersion(hints.platformVersion);
        if (major !== null && major > 0) {
          osVersion = major >= 13 ? "11" : "10";
        }
      } else if (os === "macOS" || os === "Android" || os === "ChromeOS") {
        osVersion = hints.platformVersion.replace(/(\.0)+$/, "") || osVersion;
      }
    }

    if (!type && hints.mobile === true) type = "mobile";
  }

  if (os === "Windows" && osVersion === "10" && !hints?.platformVersion) {
    // Without client hints (Firefox, old Edge) 10 and 11 look the same.
    osVersion = "10/11";
  }

  if (os === "macOS" && osVersion?.startsWith("10.15.7")) {
    // Every Mac browser reports 10.15.7 regardless of the real version.
    osVersion = null;
  }

  return {
    type: type ?? "desktop",
    vendor,
    model,
    modelIsEstimate,
    os,
    osVersion,
    browser: parsed.browser.name ?? null,
    browserVersion: parsed.browser.version ?? null,
    screenWidth: client.screenWidth || null,
    screenHeight: client.screenHeight || null,
    pixelRatio: client.pixelRatio || null,
    language: client.language,
    timezone: client.timezone,
  };
}
