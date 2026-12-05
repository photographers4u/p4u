import {
  BadgeCheck,
  CircleSlash,
  type LucideIcon,
  PauseCircle,
  PencilLine,
  Star,
  UserPlus,
} from "lucide-react";
import type { Route } from "next";
import Link from "next/link";
import {
  getStaffActivityTone,
  STAFF_ACTIVITY_PHRASES,
  STAFF_ACTIVITY_SELF_PHRASES,
  type StaffActivityTone,
} from "@/lib/staff-activity";
import type { StaffActivityRecord } from "@/server/db/dal/staff-activity";

const TONES: Record<StaffActivityTone, { icon: LucideIcon; color: string }> = {
  onboard: { icon: UserPlus, color: "var(--viz-blue)" },
  approve: { icon: BadgeCheck, color: "var(--viz-green)" },
  reject: { icon: CircleSlash, color: "var(--viz-red)" },
  hold: { icon: PauseCircle, color: "var(--viz-orange)" },
  feature: { icon: Star, color: "var(--viz-magenta)" },
  edit: { icon: PencilLine, color: "var(--muted-foreground)" },
};

const timestampFormatter = new Intl.DateTimeFormat("en-IN", {
  day: "numeric",
  month: "short",
  year: "numeric",
  hour: "numeric",
  minute: "2-digit",
  timeZone: "Asia/Kolkata",
});

/**
 * "{who} {did what} {to whom} · {when}" lines, newest first.
 * `hide` drops the part the page already makes obvious (the actor on a staff
 * member's page, the photographer on a photographer's page).
 */
export function StaffActivityFeed({
  entries,
  hide,
  emptyText = "No activity recorded yet",
}: {
  entries: StaffActivityRecord[];
  hide?: "actor" | "photographer";
  emptyText?: string;
}) {
  if (entries.length === 0) {
    return (
      <p className="rounded-lg border border-dashed border-slate-200 p-6 text-center text-sm text-slate-500">
        {emptyText}
      </p>
    );
  }

  return (
    <ol className="relative space-y-4 before:absolute before:top-2 before:bottom-2 before:left-[15px] before:w-px before:bg-slate-200">
      {entries.map((entry) => {
        const tone = TONES[getStaffActivityTone(entry.action)];
        const Icon = tone.icon;
        const phrase = STAFF_ACTIVITY_PHRASES[entry.action];

        return (
          <li key={entry.id} className="relative flex gap-3">
            <span
              className="relative flex size-8 shrink-0 items-center justify-center rounded-full bg-white ring-4 ring-white"
              style={{ color: tone.color }}
            >
              <span
                aria-hidden
                className="absolute inset-0 rounded-full"
                style={{
                  background: `color-mix(in oklab, ${tone.color} 14%, white)`,
                }}
              />
              <Icon className="relative size-4" />
            </span>
            <div className="min-w-0 flex-1 pt-1 text-sm">
              <p className="text-slate-700">
                {hide === "actor" ? null : (
                  <>
                    <Link
                      href={`/admin/performance/${entry.actorId}` as Route}
                      className="font-medium text-slate-950 hover:underline"
                    >
                      {entry.actorName}
                    </Link>{" "}
                  </>
                )}
                {hide === "photographer" ? (
                  STAFF_ACTIVITY_SELF_PHRASES[entry.action]
                ) : (
                  <>
                    {hide === "actor" ? capitalize(phrase) : phrase}{" "}
                    <Link
                      href={
                        `/admin/photographer/${entry.photographerId}` as Route
                      }
                      className="font-medium text-slate-950 hover:underline"
                    >
                      {entry.photographerName ?? "an untitled profile"}
                    </Link>
                  </>
                )}
              </p>
              <p className="mt-0.5 text-xs text-slate-500">
                {timestampFormatter.format(entry.createdAt)}
                {entry.fromReviewData ? " · from earlier review data" : ""}
              </p>
            </div>
          </li>
        );
      })}
    </ol>
  );
}

function capitalize(value: string) {
  return value.charAt(0).toUpperCase() + value.slice(1);
}
