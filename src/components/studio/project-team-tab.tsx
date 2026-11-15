"use client";

import {
  AlertCircle,
  AlertTriangle,
  Check,
  ChevronRight,
  ExternalLink,
  Loader2,
  Plus,
  Search,
  X,
} from "lucide-react";
import type { Route } from "next";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { useEffect, useRef, useState } from "react";
import { toast } from "sonner";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { apiClient } from "@/lib/api-client";
import { readApiResponse } from "@/lib/api-response";
import { getInitials, memberRoleLabels } from "@/lib/studio";
import { cn } from "@/lib/utils";
import type { StudioMemberRecord } from "@/server/db/dal/studio";
import type { ProjectTeamEntry } from "@/zod/schema/studio";
import { StudioCard } from "./studio-ui";

type Member = Pick<StudioMemberRecord, "id" | "name" | "role">;
type SaveState = "idle" | "saving" | "saved" | "error";

function newId() {
  return crypto.randomUUID().slice(0, 18);
}

export function ProjectTeamTab({
  projectId,
  team: savedTeam,
  members,
  nextHref,
}: {
  projectId: string;
  team: ProjectTeamEntry[];
  members: Member[];
  nextHref: string;
}) {
  const router = useRouter();
  const [team, setTeam] = useState(savedTeam);
  const [query, setQuery] = useState("");
  const [state, setState] = useState<SaveState>("idle");
  const teamRef = useRef(team);
  teamRef.current = team;
  const dirty = useRef(false);
  const timer = useRef<ReturnType<typeof setTimeout>>(undefined);
  const chain = useRef<Promise<boolean>>(Promise.resolve(true));

  function save() {
    clearTimeout(timer.current);
    chain.current = chain.current.then(async () => {
      if (!dirty.current) return true;
      dirty.current = false;
      setState("saving");
      try {
        const response = await apiClient.studio.projects[":id"].team.$put({
          param: { id: projectId },
          json: {
            team: teamRef.current.map((entry) => ({
              ...entry,
              name: entry.name.trim() || "Team member",
            })),
          },
        });
        if (!response.ok) {
          const { errorMessage } = await readApiResponse(response);
          dirty.current = true;
          setState("error");
          toast.error(errorMessage ?? "Couldn't save the team.");
          return false;
        }
        setState("saved");
        return true;
      } catch {
        dirty.current = true;
        setState("error");
        return false;
      }
    });
    return chain.current;
  }

  function commit(next: ProjectTeamEntry[], delay = 500) {
    setTeam(next);
    dirty.current = true;
    clearTimeout(timer.current);
    timer.current = setTimeout(() => void save(), delay);
  }

  // biome-ignore lint/correctness/useExhaustiveDependencies: unmount only
  useEffect(
    () => () => {
      void save();
    },
    [],
  );

  const added = new Set(team.flatMap((e) => (e.memberId ? [e.memberId] : [])));
  const q = query.trim().toLowerCase();
  const available = members.filter(
    (member) =>
      !added.has(member.id) &&
      (!q ||
        member.name.toLowerCase().includes(q) ||
        memberRoleLabels[member.role].toLowerCase().includes(q)),
  );

  function addMember(member: Member) {
    commit([
      ...team,
      {
        id: newId(),
        memberId: member.id,
        name: member.name,
        role: memberRoleLabels[member.role],
      },
    ]);
  }

  function addFromQuery() {
    const name = query.trim();
    if (!name) return;
    const exact = members.find(
      (member) =>
        !added.has(member.id) &&
        member.name.toLowerCase() === name.toLowerCase(),
    );
    if (exact) addMember(exact);
    else
      commit([
        ...team,
        { id: newId(), memberId: null, name: name.slice(0, 80), role: "" },
      ]);
    setQuery("");
  }

  async function done() {
    const ok = await save();
    if (ok) {
      toast.success("Team saved");
      router.refresh();
    }
  }

  return (
    <StudioCard className="p-5 sm:p-6">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div className="flex items-center gap-2">
          <h2 className="font-semibold text-slate-950">
            Team <span className="text-destructive">*</span>
          </h2>
          <span className="rounded-full bg-primary/10 px-2 py-0.5 text-[10px] font-semibold uppercase tracking-wider text-primary">
            Client-facing only
          </span>
        </div>
        <div className="flex items-center gap-3">
          <SaveIndicator state={state} />
          <Button size="sm" onClick={done} disabled={state === "saving"}>
            <Check />
            Done
          </Button>
        </div>
      </div>

      <div className="mt-5 flex flex-wrap items-center justify-between gap-3 rounded-xl border border-amber-200 bg-amber-50 px-4 py-3">
        <p className="flex items-start gap-2 text-sm text-amber-800">
          <AlertTriangle className="mt-0.5 size-4 shrink-0" />
          <span>
            <span className="font-semibold">
              This list is shown to the client. It doesn&apos;t assign crew to
              shoot events.
            </span>{" "}
            To assign crew, use the Schedule tab or Crew schedule.
          </span>
        </p>
        <Button asChild variant="outline" size="sm" className="bg-white">
          <Link href="/studio/schedule">
            Open crew schedule
            <ExternalLink />
          </Link>
        </Button>
      </div>

      <p className="mt-5 text-[11px] font-semibold uppercase tracking-wider text-slate-500">
        Your team · click to add
      </p>
      {members.length === 0 ? (
        <p className="mt-2 text-sm text-muted-foreground">
          No one on your roster yet.{" "}
          <Link href="/studio/team" className="text-primary hover:underline">
            Add team members
          </Link>{" "}
          or type a name below.
        </p>
      ) : available.length === 0 ? (
        <p className="mt-2 text-sm text-muted-foreground">
          {q
            ? "No one matches. Press Add to use this name."
            : "Everyone's added."}
        </p>
      ) : (
        <div className="mt-2 flex flex-wrap gap-2">
          {available.map((member) => (
            <button
              key={member.id}
              type="button"
              onClick={() => addMember(member)}
              className="group flex items-center gap-2 rounded-full border border-slate-200 bg-white py-1 pr-2.5 pl-1 text-sm transition-colors hover:border-primary/40 hover:bg-primary/5"
            >
              <Avatar name={member.name} />
              <span className="font-medium text-slate-900">{member.name}</span>
              <span className="text-xs text-muted-foreground">
                {memberRoleLabels[member.role]}
              </span>
              <Plus className="size-3.5 text-slate-400 group-hover:text-primary" />
            </button>
          ))}
        </div>
      )}

      <div className="mt-4 flex gap-2">
        <div className="relative min-w-0 flex-1">
          <Search className="pointer-events-none absolute top-1/2 left-3 size-4 -translate-y-1/2 text-slate-400" />
          <Input
            aria-label="Search team members or type a new name"
            value={query}
            onChange={(e) => setQuery(e.target.value)}
            onKeyDown={(e) => {
              if (e.key === "Enter") {
                e.preventDefault();
                addFromQuery();
              }
            }}
            placeholder="Search team members or type a new name…"
            maxLength={80}
            className="h-10 pl-9"
          />
        </div>
        <Button
          variant="outline"
          className="h-10"
          onClick={addFromQuery}
          disabled={!query.trim()}
        >
          <Plus />
          Add
        </Button>
      </div>

      {team.length === 0 ? (
        <p className="py-10 text-center text-sm text-muted-foreground">
          No team members added yet.
        </p>
      ) : (
        <ul className="mt-5 grid gap-2 sm:grid-cols-2">
          {team.map((entry) => (
            <li
              key={entry.id}
              className="flex items-center gap-3 rounded-xl border border-slate-200 bg-white p-2.5"
            >
              <Avatar name={entry.name} size="lg" />
              <div className="min-w-0 flex-1">
                {entry.memberId ? (
                  <p className="truncate text-sm font-medium text-slate-900">
                    {entry.name}
                  </p>
                ) : (
                  <input
                    aria-label="Name"
                    value={entry.name}
                    onChange={(e) =>
                      commit(
                        team.map((t) =>
                          t.id === entry.id
                            ? { ...t, name: e.target.value.slice(0, 80) }
                            : t,
                        ),
                        700,
                      )
                    }
                    className="w-full rounded bg-transparent text-sm font-medium text-slate-900 outline-none focus:bg-slate-50"
                  />
                )}
                <input
                  aria-label={`Role shown for ${entry.name}`}
                  value={entry.role}
                  onChange={(e) =>
                    commit(
                      team.map((t) =>
                        t.id === entry.id
                          ? { ...t, role: e.target.value.slice(0, 60) }
                          : t,
                      ),
                      700,
                    )
                  }
                  placeholder="Add a role, e.g. Lead photographer"
                  className="w-full rounded bg-transparent text-xs text-muted-foreground outline-none placeholder:text-slate-400 focus:bg-slate-50"
                />
              </div>
              <Button
                variant="ghost"
                size="icon-sm"
                aria-label={`Remove ${entry.name}`}
                className="text-slate-400 hover:bg-red-50 hover:text-red-600"
                onClick={() => commit(team.filter((t) => t.id !== entry.id))}
              >
                <X />
              </Button>
            </li>
          ))}
        </ul>
      )}

      <div className="mt-6 flex justify-end">
        <Button asChild>
          <Link href={nextHref as Route}>
            Next
            <ChevronRight />
          </Link>
        </Button>
      </div>
    </StudioCard>
  );
}

function Avatar({ name, size = "sm" }: { name: string; size?: "sm" | "lg" }) {
  return (
    <span
      aria-hidden
      className={cn(
        "flex shrink-0 items-center justify-center rounded-full bg-primary font-semibold text-primary-foreground",
        size === "lg" ? "size-9 text-xs" : "size-6 text-[10px]",
      )}
    >
      {getInitials(name) || "?"}
    </span>
  );
}

function SaveIndicator({ state }: { state: SaveState }) {
  if (state === "saving") {
    return (
      <span className="flex items-center gap-1.5 text-xs text-muted-foreground">
        <Loader2 className="size-3.5 animate-spin" />
        Saving…
      </span>
    );
  }
  if (state === "saved") {
    return (
      <span className="flex items-center gap-1.5 text-xs text-emerald-600">
        <Check className="size-3.5" />
        Saved
      </span>
    );
  }
  if (state === "error") {
    return (
      <span className="flex items-center gap-1.5 text-xs text-red-600">
        <AlertCircle className="size-3.5" />
        Not saved
      </span>
    );
  }
  return null;
}
