import "server-only";

import { customAlphabet } from "nanoid";
import { env } from "@/lib/env";
import { addDays, memberRoleLabels, todayKey } from "@/lib/studio";
import { collections } from "@/server/db";
import { studioMemberDal } from "@/server/db/dal/studio";
import { NotFoundError } from "@/server/db/helpers/errors";
import { getScheduledEvents, requireStudio } from "@/server/services/studio";

/**
 * A private iCal feed of the studio's shoots, so Google/Apple Calendar can
 * subscribe to it. The token is the only credential: anyone with the URL
 * sees the schedule, so it can be reset from the schedule page.
 */
const newToken = customAlphabet("0123456789abcdefghijklmnopqrstuvwxyz", 32);
const FEED_PAST_DAYS = 90;
const FEED_FUTURE_DAYS = 400;
const TIMEZONE = "Asia/Kolkata";

export function calendarFeedUrl(token: string) {
  return `${env.NEXT_PUBLIC_BASE_URL.replace(/\/$/, "")}/api/studio-public/calendar/${token}.ics`;
}

/** Returns the feed URL, creating the token on first use. */
export async function getCalendarFeed(userId: string) {
  const studio = await requireStudio(userId);
  await collections.studio.updateOne(
    { _id: studio.id, calendarToken: { $in: [null] } },
    { $set: { calendarToken: newToken(), updatedAt: new Date() } },
  );
  const saved = await collections.studio.findOne(
    { _id: studio.id },
    { projection: { calendarToken: 1 } },
  );
  if (!saved?.calendarToken) throw new NotFoundError("Studio not found.");
  return { url: calendarFeedUrl(saved.calendarToken) };
}

/** Issues a new token; the old URL stops working. */
export async function resetCalendarFeed(userId: string) {
  const studio = await requireStudio(userId);
  const token = newToken();
  await collections.studio.updateOne(
    { _id: studio.id },
    { $set: { calendarToken: token, updatedAt: new Date() } },
  );
  return { url: calendarFeedUrl(token) };
}

/** RFC 5545 text escaping. */
function text(value: string) {
  return value
    .replace(/\\/g, "\\\\")
    .replace(/;/g, "\\;")
    .replace(/,/g, "\\,")
    .replace(/\r?\n/g, "\\n");
}

/** Folds lines longer than 75 octets, as the spec requires. */
function fold(line: string) {
  const bytes = Buffer.from(line, "utf8");
  if (bytes.length <= 75) return line;
  const parts: string[] = [];
  let start = 0;
  while (start < bytes.length) {
    let end = Math.min(start + (start === 0 ? 75 : 74), bytes.length);
    // Don't split a multi-byte character.
    while (end < bytes.length && (bytes[end] & 0xc0) === 0x80) end--;
    parts.push(bytes.subarray(start, end).toString("utf8"));
    start = end;
  }
  return parts.join("\r\n ");
}

const compactDate = (key: string) => key.replaceAll("-", "");
const compactTime = (time: string) => `${time.replace(":", "")}00`;

function stamp(date: Date) {
  return date
    .toISOString()
    .replace(/[-:]/g, "")
    .replace(/\.\d{3}/, "");
}

/** The .ics body for a feed token, or null when the token is unknown. */
export async function buildCalendarFeed(token: string) {
  const studio = await collections.studio.findOne(
    { calendarToken: token },
    { projection: { name: 1 } },
  );
  if (!studio) return null;

  const today = todayKey();
  const [events, members] = await Promise.all([
    getScheduledEvents(
      studio._id,
      addDays(today, -FEED_PAST_DAYS),
      addDays(today, FEED_FUTURE_DAYS),
    ),
    studioMemberDal.list(studio._id),
  ]);
  const memberById = new Map(members.map((member) => [member.id, member]));
  const now = stamp(new Date());

  const lines = [
    "BEGIN:VCALENDAR",
    "VERSION:2.0",
    "PRODID:-//Photographers4U//P4U Studio//EN",
    "CALSCALE:GREGORIAN",
    "METHOD:PUBLISH",
    `X-WR-CALNAME:${text(`${studio.name} shoots`)}`,
    `X-WR-TIMEZONE:${TIMEZONE}`,
    "REFRESH-INTERVAL;VALUE=DURATION:PT1H",
  ];

  for (const event of events) {
    const crew = event.crew
      .map((slot) => {
        const member = memberById.get(slot.memberId);
        return member
          ? `${member.name} (${memberRoleLabels[slot.role]})`
          : null;
      })
      .filter(Boolean)
      .join(", ");
    const description = [
      `Client: ${event.clientName}`,
      crew ? `Crew: ${crew}` : "Crew: not assigned yet",
      event.openSlots > 0 ? `Open slots: ${event.openSlots}` : null,
      `${env.NEXT_PUBLIC_BASE_URL.replace(/\/$/, "")}/studio/projects/${event.projectId}`,
    ]
      .filter(Boolean)
      .join("\n");

    lines.push("BEGIN:VEVENT", `UID:${event.id}@studio.photographers4u`);
    lines.push(`DTSTAMP:${now}`);
    if (event.startTime) {
      const date = compactDate(event.dateKey);
      lines.push(
        `DTSTART;TZID=${TIMEZONE}:${date}T${compactTime(event.startTime)}`,
      );
      // Receptions can run past midnight: an end before the start is the
      // next day.
      if (event.endTime) {
        const endDate =
          event.endTime < event.startTime
            ? compactDate(addDays(event.dateKey, 1))
            : date;
        lines.push(
          `DTEND;TZID=${TIMEZONE}:${endDate}T${compactTime(event.endTime)}`,
        );
      }
    } else {
      lines.push(
        `DTSTART;VALUE=DATE:${compactDate(event.dateKey)}`,
        `DTEND;VALUE=DATE:${compactDate(addDays(event.dateKey, 1))}`,
      );
    }
    lines.push(
      `SUMMARY:${text(`${event.name} · ${event.projectName}`)}`,
      `DESCRIPTION:${text(description)}`,
    );
    if (event.venue) lines.push(`LOCATION:${text(event.venue)}`);
    lines.push("END:VEVENT");
  }

  lines.push("END:VCALENDAR");
  return `${lines.map(fold).join("\r\n")}\r\n`;
}
