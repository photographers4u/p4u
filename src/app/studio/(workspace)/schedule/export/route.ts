import { headers } from "next/headers";
import { NextResponse } from "next/server";
import { addDays, memberRoleLabels, todayKey } from "@/lib/studio";
import {
  getScheduleData,
  getStudioPageContext,
} from "@/server/services/studio";

const DATE_KEY = /^\d{4}-\d{2}-\d{2}$/;
const MAX_DAYS = 400;

/** Quotes a CSV cell and stops spreadsheets from running it as a formula. */
function cell(value: string | number | null | undefined) {
  let text = value == null ? "" : String(value);
  if (/^[=+\-@\t\r]/.test(text)) text = `'${text}`;
  return `"${text.replace(/"/g, '""')}"`;
}

export async function GET(request: Request) {
  const { user } = await getStudioPageContext(await headers(), "schedule.view");
  const url = new URL(request.url);
  const today = todayKey();
  let from = url.searchParams.get("from") ?? "";
  let to = url.searchParams.get("to") ?? "";

  if (!DATE_KEY.test(from)) from = `${today.slice(0, 7)}-01`;
  if (!DATE_KEY.test(to) || to <= from) to = addDays(from, 42);
  if (to > addDays(from, MAX_DAYS)) to = addDays(from, MAX_DAYS);

  const { events, members } = await getScheduleData(user.id, from, to);
  const memberById = new Map(members.map((member) => [member.id, member]));

  const rows = [
    [
      "Date",
      "Start",
      "End",
      "Project",
      "Client",
      "Event",
      "Venue",
      "Crew needed",
      "Crew assigned",
      "Crew",
      "Status",
    ],
    ...events.map((event) => [
      event.dateKey,
      event.startTime,
      event.endTime,
      event.projectName,
      event.clientName,
      event.name,
      event.venue,
      event.crewNeeded,
      event.crew.length,
      event.crew
        .map((crew) => {
          const member = memberById.get(crew.memberId);
          return member
            ? `${member.name} (${memberRoleLabels[crew.role]})`
            : "Removed member";
        })
        .join("; "),
      event.crew.length === 0
        ? "Unassigned"
        : event.openSlots > 0
          ? "Partly staffed"
          : "Staffed",
    ]),
  ];

  const csv = `﻿${rows.map((row) => row.map(cell).join(",")).join("\r\n")}\r\n`;

  return new NextResponse(csv, {
    headers: {
      "Content-Type": "text/csv; charset=utf-8",
      "Content-Disposition": `attachment; filename="crew-schedule-${from}-to-${addDays(to, -1)}.csv"`,
      "Cache-Control": "no-store",
    },
  });
}
