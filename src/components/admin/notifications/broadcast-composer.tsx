"use client";

import {
  Bell,
  CalendarClock,
  LoaderCircle,
  Search,
  Send,
  UserRound,
  Users,
  X,
} from "lucide-react";
import { useRouter } from "next/navigation";
import { useEffect, useState } from "react";
import { toast } from "sonner";
import {
  AlertDialog,
  AlertDialogAction,
  AlertDialogCancel,
  AlertDialogContent,
  AlertDialogDescription,
  AlertDialogFooter,
  AlertDialogHeader,
  AlertDialogTitle,
} from "@/components/ui/alert-dialog";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Textarea } from "@/components/ui/textarea";
import { siteConfig } from "@/config/site";
import { apiClient } from "@/lib/api-client";
import { readApiResponse } from "@/lib/api-response";
import { cn } from "@/lib/utils";
import type { AdminSearchUser } from "@/server/db/dal/admin-search";
import {
  ADMIN_BROADCAST_BODY_MAX,
  ADMIN_BROADCAST_MAX_DAYS_AHEAD,
  ADMIN_BROADCAST_TITLE_MAX,
  isValidBroadcastLink,
} from "@/zod/schema/admin-broadcast";

const IST = "Asia/Kolkata";
const SEARCH_DEBOUNCE_MS = 250;

/** Today's date and the next full hour, in IST, for the schedule inputs. */
function defaultScheduleIst() {
  const next = new Date(Date.now() + 60 * 60 * 1000);
  const parts = new Intl.DateTimeFormat("en-CA", {
    timeZone: IST,
    year: "numeric",
    month: "2-digit",
    day: "2-digit",
    hour: "2-digit",
    hourCycle: "h23",
  }).formatToParts(next);
  const get = (type: string) =>
    parts.find((part) => part.type === type)?.value ?? "";
  return {
    date: `${get("year")}-${get("month")}-${get("day")}`,
    time: `${get("hour")}:00`,
  };
}

/** IST wall-clock date + time -> UTC instant. India has no DST. */
function istToDate(date: string, time: string) {
  const at = new Date(`${date}T${time}:00+05:30`);
  return Number.isNaN(at.getTime()) ? null : at;
}

const istFormatter = new Intl.DateTimeFormat("en-IN", {
  timeZone: IST,
  weekday: "short",
  day: "numeric",
  month: "short",
  hour: "numeric",
  minute: "2-digit",
});

function UserPicker({
  selected,
  onSelect,
}: {
  selected: AdminSearchUser | null;
  onSelect: (user: AdminSearchUser | null) => void;
}) {
  const [query, setQuery] = useState("");
  const [results, setResults] = useState<AdminSearchUser[]>([]);
  const [isSearching, setIsSearching] = useState(false);

  // Debounced server search; the latest query wins.
  useEffect(() => {
    const term = query.trim();
    if (term.length < 2) {
      setResults([]);
      setIsSearching(false);
      return;
    }
    let cancelled = false;
    setIsSearching(true);
    const timer = window.setTimeout(async () => {
      try {
        const response = await apiClient.admin.search.$get({
          query: { q: term, scope: "users" },
        });
        if (!cancelled && response.ok) {
          setResults((await response.json()).users);
        }
      } catch {
        if (!cancelled) setResults([]);
      } finally {
        if (!cancelled) setIsSearching(false);
      }
    }, SEARCH_DEBOUNCE_MS);
    return () => {
      cancelled = true;
      window.clearTimeout(timer);
    };
  }, [query]);

  if (selected) {
    return (
      <div className="flex items-center justify-between gap-3 rounded-lg border border-slate-200 bg-slate-50 px-3 py-2">
        <div className="flex min-w-0 items-center gap-3">
          <span className="flex size-8 shrink-0 items-center justify-center rounded-full bg-white text-slate-500 ring-1 ring-slate-200">
            <UserRound className="size-4" />
          </span>
          <div className="min-w-0">
            <p className="truncate text-sm font-medium text-slate-950">
              {selected.name}
            </p>
            <p className="truncate text-xs text-slate-500">
              {[selected.email, selected.phoneNumber]
                .filter(Boolean)
                .join(" · ")}
            </p>
          </div>
        </div>
        <Button
          type="button"
          variant="ghost"
          size="icon-sm"
          aria-label="Choose someone else"
          onClick={() => onSelect(null)}
        >
          <X />
        </Button>
      </div>
    );
  }

  return (
    <div className="space-y-1.5">
      <div className="relative">
        {isSearching ? (
          <LoaderCircle className="absolute top-1/2 left-2.5 size-4 -translate-y-1/2 animate-spin text-slate-400" />
        ) : (
          <Search className="absolute top-1/2 left-2.5 size-4 -translate-y-1/2 text-slate-400" />
        )}
        <Input
          id="broadcast-user"
          value={query}
          onChange={(event) => setQuery(event.target.value)}
          placeholder="Search by name, email or phone"
          className="pl-8"
          autoComplete="off"
        />
      </div>
      {query.trim().length >= 2 ? (
        <div className="max-h-56 overflow-y-auto rounded-lg border border-slate-200 p-1">
          {results.length === 0 ? (
            <p className="px-3 py-4 text-center text-sm text-slate-500">
              {isSearching ? "Searching…" : "No users match"}
            </p>
          ) : (
            results.map((user) => (
              <button
                key={user.id}
                type="button"
                onClick={() => {
                  onSelect(user);
                  setQuery("");
                }}
                className="flex w-full flex-col items-start rounded-md px-3 py-2 text-left hover:bg-slate-100"
              >
                <span className="text-sm font-medium text-slate-950">
                  {user.name}
                </span>
                <span className="text-xs text-slate-500">
                  {[user.email, user.phoneNumber, user.role]
                    .filter(Boolean)
                    .join(" · ")}
                </span>
              </button>
            ))
          )}
        </div>
      ) : null}
    </div>
  );
}

function SegmentedToggle<TValue extends string>({
  value,
  options,
  onChange,
  label,
}: {
  value: TValue;
  options: { value: TValue; label: string; icon: typeof Bell }[];
  onChange: (value: TValue) => void;
  label: string;
}) {
  return (
    <fieldset
      aria-label={label}
      className="inline-flex w-fit min-w-0 rounded-lg border border-slate-200 bg-slate-50 p-0.5"
    >
      {options.map((option) => {
        const Icon = option.icon;
        const active = option.value === value;
        return (
          <button
            key={option.value}
            type="button"
            aria-pressed={active}
            onClick={() => onChange(option.value)}
            className={cn(
              "flex items-center gap-1.5 rounded-md px-3 py-1.5 text-sm font-medium transition-colors",
              active
                ? "bg-white text-slate-950 shadow-sm ring-1 ring-slate-200"
                : "text-slate-500 hover:text-slate-900",
            )}
          >
            <Icon className="size-4" />
            {option.label}
          </button>
        );
      })}
    </fieldset>
  );
}

/** How the notification will look in the bell and as a phone push. */
function BroadcastPreview({
  title,
  body,
  link,
}: {
  title: string;
  body: string;
  link: string;
}) {
  const shownTitle = title.trim() || "Your title";
  const shownBody = body.trim() || "Your message appears here.";
  return (
    <div className="space-y-4">
      <div>
        <p className="mb-1.5 text-xs font-medium uppercase tracking-wide text-slate-400">
          In the bell (website and app)
        </p>
        <div className="rounded-lg border border-slate-200 bg-white p-1 shadow-sm">
          <div className="flex flex-col items-start gap-0.5 rounded-md px-2 py-1.5">
            <span className="flex w-full items-center gap-2">
              <span className="size-1.5 shrink-0 rounded-full bg-primary" />
              <span className="text-sm font-medium break-words text-slate-900">
                {shownTitle}
              </span>
            </span>
            <span className="text-xs break-words whitespace-pre-line text-slate-500">
              {shownBody}
            </span>
            <span className="text-[11px] text-slate-400">just now</span>
          </div>
        </div>
      </div>
      <div>
        <p className="mb-1.5 text-xs font-medium uppercase tracking-wide text-slate-400">
          Phone push
        </p>
        <div className="rounded-2xl bg-slate-900 p-3 text-white shadow-sm">
          <div className="flex items-center gap-1.5 text-[11px] text-slate-300">
            {/* biome-ignore lint/performance/noImgElement: tiny static logo */}
            <img src="/logo-192.png" alt="" className="size-4 rounded" />
            <span>{siteConfig.name}</span>
            <span>· now</span>
          </div>
          <p className="mt-1.5 text-sm font-semibold break-words">
            {shownTitle}
          </p>
          <p className="line-clamp-2 text-sm break-words text-slate-300">
            {shownBody}
          </p>
        </div>
      </div>
      {link.trim() ? (
        <p className="text-xs break-all text-slate-500">
          Tapping it opens <span className="font-mono">{link.trim()}</span>
        </p>
      ) : (
        <p className="text-xs text-slate-500">
          No link: it only shows the message.
        </p>
      )}
    </div>
  );
}

export function BroadcastComposer({ audienceSize }: { audienceSize: number }) {
  const router = useRouter();
  const [title, setTitle] = useState("");
  const [body, setBody] = useState("");
  const [link, setLink] = useState("");
  const [audience, setAudience] = useState<"user" | "all">("user");
  const [user, setUser] = useState<AdminSearchUser | null>(null);
  const [timing, setTiming] = useState<"now" | "schedule">("now");
  const [schedule, setSchedule] = useState(defaultScheduleIst);
  const [confirmOpen, setConfirmOpen] = useState(false);
  const [sending, setSending] = useState(false);

  const sendAt =
    timing === "schedule" ? istToDate(schedule.date, schedule.time) : null;

  function validate() {
    if (!title.trim()) return "Add a title.";
    if (!body.trim()) return "Add a message.";
    if (link.trim() && !isValidBroadcastLink(link.trim())) {
      return "Link must be a site path like /studio or an https:// URL.";
    }
    if (audience === "user" && !user) return "Pick who to send it to.";
    if (timing === "schedule") {
      if (!sendAt) return "Pick a date and time.";
      if (sendAt.getTime() <= Date.now()) return "Pick a time in the future.";
      if (
        sendAt.getTime() >
        Date.now() + ADMIN_BROADCAST_MAX_DAYS_AHEAD * 24 * 60 * 60 * 1000
      ) {
        return `Schedule at most ${ADMIN_BROADCAST_MAX_DAYS_AHEAD} days ahead.`;
      }
    }
    return null;
  }

  function onSubmit(event: React.FormEvent) {
    event.preventDefault();
    const problem = validate();
    if (problem) {
      toast.error(problem);
      return;
    }
    if (audience === "all") {
      setConfirmOpen(true);
      return;
    }
    void send();
  }

  async function send() {
    setSending(true);
    try {
      const response = await apiClient.admin.notifications.$post({
        json: {
          title: title.trim(),
          body: body.trim(),
          link: link.trim() || null,
          audience:
            audience === "user" && user
              ? { kind: "user", userId: user.id }
              : { kind: "all" },
          sendAt: sendAt ? sendAt.toISOString() : null,
        },
      });
      const { errorMessage } = await readApiResponse(response);
      if (!response.ok) {
        toast.error(errorMessage ?? "Couldn't send the notification.");
        return;
      }
      toast.success(
        sendAt
          ? `Scheduled for ${istFormatter.format(sendAt)} IST`
          : audience === "all"
            ? "Sending to everyone. Progress shows below."
            : `Sent to ${user?.name ?? "the user"}`,
      );
      setTitle("");
      setBody("");
      setLink("");
      setUser(null);
      setConfirmOpen(false);
      router.refresh();
    } catch {
      toast.error("Network error. Please try again.");
    } finally {
      setSending(false);
    }
  }

  return (
    <section className="grid gap-6 rounded-lg border border-slate-200 p-5 lg:grid-cols-[minmax(0,1fr)_320px]">
      <form onSubmit={onSubmit} className="grid content-start gap-5">
        <div className="grid gap-1.5">
          <div className="flex items-center justify-between">
            <Label htmlFor="broadcast-title">Title</Label>
            <span className="text-xs text-slate-400 tabular-nums">
              {title.length}/{ADMIN_BROADCAST_TITLE_MAX}
            </span>
          </div>
          <Input
            id="broadcast-title"
            value={title}
            maxLength={ADMIN_BROADCAST_TITLE_MAX}
            placeholder="New: Contact Sheet for every studio"
            onChange={(event) => setTitle(event.target.value)}
          />
        </div>

        <div className="grid gap-1.5">
          <div className="flex items-center justify-between">
            <Label htmlFor="broadcast-body">Message</Label>
            <span className="text-xs text-slate-400 tabular-nums">
              {body.length}/{ADMIN_BROADCAST_BODY_MAX}
            </span>
          </div>
          <Textarea
            id="broadcast-body"
            value={body}
            rows={4}
            maxLength={ADMIN_BROADCAST_BODY_MAX}
            placeholder="Share selected photos with clients and let them pick favourites."
            onChange={(event) => setBody(event.target.value)}
          />
        </div>

        <div className="grid gap-1.5">
          <Label htmlFor="broadcast-link">
            Link <span className="font-normal text-slate-400">(optional)</span>
          </Label>
          <Input
            id="broadcast-link"
            value={link}
            placeholder="/studio/contact-sheets or https://…"
            onChange={(event) => setLink(event.target.value)}
          />
        </div>

        <div className="grid gap-2">
          <Label>Send to</Label>
          <SegmentedToggle
            label="Send to"
            value={audience}
            onChange={setAudience}
            options={[
              { value: "user", label: "One user", icon: UserRound },
              { value: "all", label: "All users", icon: Users },
            ]}
          />
          {audience === "user" ? (
            <UserPicker selected={user} onSelect={setUser} />
          ) : (
            <p className="text-sm text-slate-500">
              Every account except banned ones:{" "}
              <span className="font-medium text-slate-900">
                {audienceSize.toLocaleString("en-IN")} users
              </span>
              .
            </p>
          )}
        </div>

        <div className="grid gap-2">
          <Label>When</Label>
          <SegmentedToggle
            label="When"
            value={timing}
            onChange={setTiming}
            options={[
              { value: "now", label: "Send now", icon: Send },
              { value: "schedule", label: "Schedule", icon: CalendarClock },
            ]}
          />
          {timing === "schedule" ? (
            <div className="flex flex-wrap items-end gap-3">
              <div className="grid gap-1.5">
                <Label
                  htmlFor="broadcast-date"
                  className="text-xs text-slate-500"
                >
                  Date
                </Label>
                <Input
                  id="broadcast-date"
                  type="date"
                  value={schedule.date}
                  onChange={(event) =>
                    setSchedule((s) => ({ ...s, date: event.target.value }))
                  }
                  className="w-40"
                />
              </div>
              <div className="grid gap-1.5">
                <Label
                  htmlFor="broadcast-time"
                  className="text-xs text-slate-500"
                >
                  Time (IST)
                </Label>
                <Input
                  id="broadcast-time"
                  type="time"
                  step={300}
                  value={schedule.time}
                  onChange={(event) =>
                    setSchedule((s) => ({ ...s, time: event.target.value }))
                  }
                  className="w-32"
                />
              </div>
              {sendAt ? (
                <p className="pb-2 text-xs text-slate-500">
                  Goes out within 5 minutes of {istFormatter.format(sendAt)} IST
                </p>
              ) : null}
            </div>
          ) : null}
        </div>

        <div>
          <Button type="submit" disabled={sending}>
            {sending ? (
              <LoaderCircle className="animate-spin" />
            ) : timing === "schedule" ? (
              <CalendarClock />
            ) : (
              <Send />
            )}
            {timing === "schedule" ? "Schedule notification" : "Send now"}
          </Button>
        </div>
      </form>

      <aside className="rounded-lg bg-slate-50 p-4">
        <p className="mb-3 flex items-center gap-1.5 text-sm font-medium text-slate-950">
          <Bell className="size-4" />
          Preview
        </p>
        <BroadcastPreview title={title} body={body} link={link} />
      </aside>

      <AlertDialog open={confirmOpen} onOpenChange={setConfirmOpen}>
        <AlertDialogContent>
          <AlertDialogHeader>
            <AlertDialogTitle>Send to all users?</AlertDialogTitle>
            <AlertDialogDescription>
              “{title.trim()}” goes to everyone on {siteConfig.name}:{" "}
              {audienceSize.toLocaleString("en-IN")} users, in the bell and as a
              push on their phones and browsers
              {sendAt ? `, at ${istFormatter.format(sendAt)} IST` : ", now"}.
              This can't be undone once it starts sending.
            </AlertDialogDescription>
          </AlertDialogHeader>
          <AlertDialogFooter>
            <AlertDialogCancel disabled={sending}>Cancel</AlertDialogCancel>
            <AlertDialogAction
              disabled={sending}
              onClick={(event) => {
                // Keep the dialog open until the request finishes.
                event.preventDefault();
                void send();
              }}
            >
              {sending ? <LoaderCircle className="animate-spin" /> : null}
              {sendAt ? "Schedule for everyone" : "Send to everyone"}
            </AlertDialogAction>
          </AlertDialogFooter>
        </AlertDialogContent>
      </AlertDialog>
    </section>
  );
}
