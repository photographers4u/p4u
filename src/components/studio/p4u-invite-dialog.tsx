"use client";

import {
  ArrowLeft,
  Check,
  ExternalLink,
  Loader2,
  MapPin,
  Search,
  Send,
  UserPlus,
} from "lucide-react";
import { useRouter } from "next/navigation";
import { useEffect, useRef, useState } from "react";
import { toast } from "sonner";
import { Button } from "@/components/ui/button";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogTitle,
  DialogTrigger,
} from "@/components/ui/dialog";
import { Input } from "@/components/ui/input";
import { apiClient } from "@/lib/api-client";
import { readApiResponse } from "@/lib/api-response";
import { getInitials, memberRoleLabels, memberTypeLabels } from "@/lib/studio";
import { cn } from "@/lib/utils";
import {
  type MemberRole,
  type MemberType,
  memberRoleValues,
  memberTypeValues,
} from "@/zod/schema/studio";

type Result = {
  id: string;
  name: string;
  avatar: string | null;
  city: string | null;
  experienceYears: string | null;
  profilePath: string | null;
  status: "invited" | "accepted" | "declined" | null;
};

const selectClass =
  "h-10 w-full rounded-md border border-input bg-white px-2.5 text-sm outline-none focus-visible:border-ring focus-visible:ring-3 focus-visible:ring-ring/50";

/** Search Photographers4U and invite a photographer to the studio team. */
export function P4uInviteDialog({ trigger }: { trigger: React.ReactNode }) {
  const router = useRouter();
  const [open, setOpen] = useState(false);
  const [query, setQuery] = useState("");
  const [results, setResults] = useState<Result[]>([]);
  const [searching, setSearching] = useState(false);
  const [searched, setSearched] = useState(false);
  const [picked, setPicked] = useState<Result | null>(null);
  const [role, setRole] = useState<MemberRole>("photographer");
  const [type, setType] = useState<MemberType>("freelancer");
  const [sending, setSending] = useState(false);
  const requestId = useRef(0);

  useEffect(() => {
    if (!open) return;
    const q = query.trim();
    if (q.length < 2) {
      setResults([]);
      setSearched(false);
      return;
    }
    const id = ++requestId.current;
    setSearching(true);
    const timer = setTimeout(async () => {
      try {
        const response = await apiClient.studio.team["p4u-search"].$get({
          query: { q },
        });
        const { payload, errorMessage } = await readApiResponse<{
          results: Result[];
        }>(response);
        if (id !== requestId.current) return;
        if (!response.ok) {
          toast.error(errorMessage ?? "Search failed.");
          return;
        }
        setResults(payload?.results ?? []);
        setSearched(true);
      } catch {
        if (id === requestId.current) toast.error("Network error.");
      } finally {
        if (id === requestId.current) setSearching(false);
      }
    }, 300);
    return () => clearTimeout(timer);
  }, [query, open]);

  function reset() {
    setQuery("");
    setResults([]);
    setSearched(false);
    setPicked(null);
    setRole("photographer");
    setType("freelancer");
  }

  async function sendInvite() {
    if (!picked) return;
    setSending(true);
    try {
      const response = await apiClient.studio.members.invite.$post({
        json: { photographerId: picked.id, role, type },
      });
      const { errorMessage } = await readApiResponse(response);
      if (!response.ok) {
        toast.error(errorMessage ?? "Couldn't send the invite.");
        return;
      }
      toast.success(`Invite sent to ${picked.name}`);
      setOpen(false);
      reset();
      router.refresh();
    } catch {
      toast.error("Network error. Please try again.");
    } finally {
      setSending(false);
    }
  }

  return (
    <Dialog
      open={open}
      onOpenChange={(next) => {
        setOpen(next);
        if (!next) reset();
      }}
    >
      <DialogTrigger asChild>{trigger}</DialogTrigger>
      <DialogContent className="flex max-h-[85svh] max-w-[calc(100%-2rem)] flex-col gap-0 p-0 sm:max-w-lg">
        <div className="space-y-1 border-b border-slate-200 px-5 py-4">
          <DialogTitle>Add from Photographers4U</DialogTitle>
          <DialogDescription>
            Find a photographer on the platform and invite them to your team.
            Their phone and email are shared with you once they accept.
          </DialogDescription>
        </div>

        {picked ? (
          <div className="space-y-4 px-5 py-5">
            <button
              type="button"
              onClick={() => setPicked(null)}
              className="flex items-center gap-1 text-sm text-muted-foreground hover:text-foreground"
            >
              <ArrowLeft className="size-4" />
              Back to results
            </button>
            <PhotographerRow result={picked} />
            <div className="grid gap-3 sm:grid-cols-2">
              <label className="space-y-1.5">
                <span className="text-xs font-medium text-slate-700">Role</span>
                <select
                  value={role}
                  onChange={(e) => setRole(e.target.value as MemberRole)}
                  className={selectClass}
                >
                  {memberRoleValues.map((value) => (
                    <option key={value} value={value}>
                      {memberRoleLabels[value]}
                    </option>
                  ))}
                </select>
              </label>
              <label className="space-y-1.5">
                <span className="text-xs font-medium text-slate-700">Type</span>
                <select
                  value={type}
                  onChange={(e) => setType(e.target.value as MemberType)}
                  className={selectClass}
                >
                  {memberTypeValues.map((value) => (
                    <option key={value} value={value}>
                      {memberTypeLabels[value]}
                    </option>
                  ))}
                </select>
              </label>
            </div>
            <p className="rounded-lg bg-slate-50 px-3 py-2 text-xs text-muted-foreground">
              {picked.name} gets a notification on Photographers4U. They show as
              “Invite pending” on your team until they accept, and can be
              assigned to events after that.
            </p>
            <div className="flex justify-end gap-2">
              <Button variant="outline" onClick={() => setPicked(null)}>
                Cancel
              </Button>
              <Button onClick={sendInvite} disabled={sending}>
                {sending ? <Loader2 className="animate-spin" /> : <Send />}
                Send invite
              </Button>
            </div>
          </div>
        ) : (
          <>
            <div className="px-5 pt-4">
              <div className="relative">
                <Search className="pointer-events-none absolute top-1/2 left-3 size-4 -translate-y-1/2 text-slate-400" />
                <Input
                  aria-label="Search photographers by name or city"
                  value={query}
                  onChange={(e) => setQuery(e.target.value)}
                  placeholder="Search by name or city…"
                  maxLength={60}
                  className="h-10 pl-9"
                />
                {searching && (
                  <Loader2 className="absolute top-1/2 right-3 size-4 -translate-y-1/2 animate-spin text-slate-400" />
                )}
              </div>
            </div>
            <div className="min-h-40 flex-1 overflow-y-auto px-3 py-3">
              {query.trim().length < 2 ? (
                <p className="px-2 py-8 text-center text-sm text-muted-foreground">
                  Type at least 2 letters to search approved photographers.
                </p>
              ) : searched && results.length === 0 && !searching ? (
                <p className="px-2 py-8 text-center text-sm text-muted-foreground">
                  No photographers found. Try another name or city.
                </p>
              ) : (
                <ul className="space-y-1">
                  {results.map((result) => {
                    const blocked =
                      result.status === "invited" ||
                      result.status === "accepted";
                    return (
                      <li
                        key={result.id}
                        className="flex items-center gap-2 rounded-lg px-2 py-2 hover:bg-slate-50"
                      >
                        <div className="min-w-0 flex-1">
                          <PhotographerRow result={result} />
                        </div>
                        {blocked ? (
                          <span className="flex items-center gap-1 text-xs font-medium text-muted-foreground">
                            <Check className="size-3.5" />
                            {result.status === "accepted"
                              ? "On your team"
                              : "Invited"}
                          </span>
                        ) : (
                          <Button size="sm" onClick={() => setPicked(result)}>
                            <UserPlus />
                            {result.status === "declined"
                              ? "Invite again"
                              : "Invite"}
                          </Button>
                        )}
                      </li>
                    );
                  })}
                </ul>
              )}
            </div>
          </>
        )}
      </DialogContent>
    </Dialog>
  );
}

function PhotographerRow({ result }: { result: Result }) {
  return (
    <div className="flex min-w-0 items-center gap-3">
      {result.avatar ? (
        // biome-ignore lint/performance/noImgElement: remote profile photo
        <img
          src={result.avatar}
          alt=""
          className="size-10 shrink-0 rounded-full object-cover"
        />
      ) : (
        <span className="flex size-10 shrink-0 items-center justify-center rounded-full bg-primary/10 text-xs font-semibold text-primary">
          {getInitials(result.name)}
        </span>
      )}
      <div className="min-w-0">
        <p className="truncate text-sm font-medium text-slate-900">
          {result.name}
        </p>
        <p className="flex flex-wrap items-center gap-x-2 text-xs text-muted-foreground">
          {result.city && (
            <span className="flex items-center gap-0.5">
              <MapPin className="size-3" />
              {result.city}
            </span>
          )}
          {result.experienceYears && (
            <span>{result.experienceYears} yrs exp.</span>
          )}
          {result.profilePath && (
            <a
              href={result.profilePath}
              target="_blank"
              rel="noopener noreferrer"
              className={cn(
                "flex items-center gap-0.5 text-primary hover:underline",
              )}
            >
              Profile
              <ExternalLink className="size-3" />
            </a>
          )}
        </p>
      </div>
    </div>
  );
}
