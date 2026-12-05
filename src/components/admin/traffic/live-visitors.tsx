"use client";

import { Laptop, Smartphone, Tablet } from "lucide-react";
import { useEffect, useState } from "react";
import type { TrafficLive } from "@/server/services/admin-site-analytics";
import { formatCount, formatTimeAgo } from "./format";

const REFRESH_MS = 10_000;

function DeviceIcon({ type }: { type: string | null }) {
  const Icon =
    type === "mobile" ? Smartphone : type === "tablet" ? Tablet : Laptop;
  return <Icon className="size-4 shrink-0 text-slate-400" aria-hidden />;
}

/** Who is on the site right now. Polls every 10 seconds while visible. */
export function LiveVisitors({ initial }: { initial: TrafficLive }) {
  const [data, setData] = useState(initial);
  const [now, setNow] = useState(() => Date.now());
  const [failed, setFailed] = useState(false);

  useEffect(() => {
    let cancelled = false;

    async function refresh() {
      if (document.visibilityState !== "visible") return;
      try {
        const response = await fetch("/admin/traffic/live-data", {
          cache: "no-store",
        });
        if (!response.ok) throw new Error(String(response.status));
        const next = (await response.json()) as TrafficLive;
        if (!cancelled) {
          setData(next);
          setFailed(false);
        }
      } catch {
        if (!cancelled) setFailed(true);
      }
      if (!cancelled) setNow(Date.now());
    }

    const timer = setInterval(refresh, REFRESH_MS);
    const tick = setInterval(() => setNow(Date.now()), 5000);
    document.addEventListener("visibilitychange", refresh);
    return () => {
      cancelled = true;
      clearInterval(timer);
      clearInterval(tick);
      document.removeEventListener("visibilitychange", refresh);
    };
  }, []);

  const maxMinute = Math.max(...data.pageviewsPerMinute, 1);

  return (
    <div className="grid gap-6 xl:grid-cols-[260px_minmax(0,1fr)]">
      <div className="space-y-5">
        <div>
          <p className="flex items-center gap-2 text-sm text-slate-500">
            <span className="relative flex size-2.5">
              <span className="absolute inline-flex size-full animate-ping rounded-full bg-[var(--viz-green)] opacity-60" />
              <span className="relative inline-flex size-2.5 rounded-full bg-[var(--viz-green)]" />
            </span>
            On the site now
          </p>
          <p className="mt-1 text-4xl font-semibold tracking-tight text-slate-950 tabular-nums">
            {formatCount(data.activeVisitors)}
          </p>
          <p className="text-xs text-slate-500">
            Visits active in the last 5 minutes
            {failed ? " · couldn't refresh, retrying" : ""}
          </p>
        </div>

        <div>
          <p className="mb-1.5 text-xs font-medium text-slate-500">
            Page views per minute, last 30 minutes
          </p>
          <div
            className="flex h-14 items-end gap-[3px]"
            role="img"
            aria-label={`${data.pageviewsPerMinute.reduce((a, b) => a + b, 0)} page views in the last 30 minutes`}
          >
            {data.pageviewsPerMinute.map((views, index) => (
              <span
                // biome-ignore lint/suspicious/noArrayIndexKey: fixed 30-minute slots
                key={index}
                title={`${views} page views`}
                className="flex-1 rounded-sm bg-[var(--viz-blue)]"
                style={{
                  height: `${Math.max(4, (views / maxMinute) * 100)}%`,
                  opacity: views === 0 ? 0.15 : 0.85,
                }}
              />
            ))}
          </div>
        </div>

        <div>
          <p className="mb-1.5 text-xs font-medium text-slate-500">
            Pages being viewed
          </p>
          {data.pages.length === 0 ? (
            <p className="text-sm text-slate-500">Nobody right now</p>
          ) : (
            <ul className="space-y-1 text-sm">
              {data.pages.map((page) => (
                <li key={page.path} className="flex justify-between gap-3">
                  <span className="truncate font-mono text-xs">
                    {page.path}
                  </span>
                  <span className="text-slate-600 tabular-nums">
                    {page.sessions}
                  </span>
                </li>
              ))}
            </ul>
          )}
        </div>
      </div>

      <div className="min-w-0">
        <p className="mb-2 text-xs font-medium text-slate-500">Live visits</p>
        {data.sessions.length === 0 ? (
          <p className="rounded-lg border border-dashed border-slate-200 p-6 text-center text-sm text-slate-500">
            No one is on the site right now. New visits appear here within 10
            seconds.
          </p>
        ) : (
          <div className="overflow-x-auto">
            <table className="w-full min-w-[640px] text-sm">
              <thead>
                <tr className="border-b border-slate-200 text-left text-xs text-slate-500">
                  <th className="pb-2 font-medium">Where</th>
                  <th className="pb-2 font-medium">Device</th>
                  <th className="pb-2 font-medium">Current page</th>
                  <th className="pb-2 font-medium">Source</th>
                  <th className="pb-2 text-right font-medium">Pages</th>
                  <th className="pb-2 text-right font-medium">Started</th>
                </tr>
              </thead>
              <tbody>
                {data.sessions.map((session) => (
                  <tr
                    key={session.id}
                    className="border-b border-slate-100 last:border-0"
                  >
                    <td className="py-2 pr-3">
                      <span className="font-medium">
                        {session.locality
                          ? `${session.locality}, ${session.city ?? ""}`
                          : (session.city ?? "Unknown city")}
                      </span>
                      <span className="block text-xs text-slate-500">
                        {[session.region, session.countryCode]
                          .filter(Boolean)
                          .join(", ") || "Location unknown"}
                      </span>
                    </td>
                    <td className="py-2 pr-3">
                      <span className="flex items-center gap-2">
                        <DeviceIcon type={session.deviceType} />
                        <span className="min-w-0">
                          <span className="block max-w-[180px] truncate">
                            {session.model ?? session.os ?? "Unknown"}
                          </span>
                          <span className="block text-xs text-slate-500">
                            {[session.os, session.browser]
                              .filter(Boolean)
                              .join(" · ")}
                          </span>
                        </span>
                      </span>
                    </td>
                    <td className="max-w-[200px] truncate py-2 pr-3 font-mono text-xs">
                      {session.page}
                    </td>
                    <td className="py-2 pr-3 text-xs">
                      {session.channel}
                      {session.referrerHost ? (
                        <span className="block text-slate-500">
                          {session.referrerHost}
                        </span>
                      ) : null}
                    </td>
                    <td className="py-2 text-right tabular-nums">
                      {session.pageviews}
                    </td>
                    <td className="py-2 pl-3 text-right text-xs whitespace-nowrap text-slate-500">
                      {formatTimeAgo(session.startedAt, now)}
                      {session.signedIn ? (
                        <span className="block text-[var(--viz-green)]">
                          Signed in
                        </span>
                      ) : null}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </div>
    </div>
  );
}
