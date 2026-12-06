"use client";

import { MessageCircle, ShieldCheck, Users } from "lucide-react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { useState } from "react";
import { toast } from "sonner";
import { EmptyState, Pill, StudioCard } from "@/components/studio/studio-ui";
import { Button } from "@/components/ui/button";
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@/components/ui/select";
import { apiClient } from "@/lib/api-client";
import { readApiResponse } from "@/lib/api-response";
import { whatsappLink } from "@/lib/studio";
import {
  type StudioAccessLevel,
  studioAccessDescriptions,
  studioAccessLabels,
  studioAccessLevelValues,
} from "@/lib/studio-permissions";

export type TeamAccessRow = {
  id: string;
  name: string;
  jobLabel: string;
  phone: string | null;
  email: string | null;
  accessLevel: StudioAccessLevel;
  /** A P4U account is attached (signed in once, or accepted an invite). */
  linked: boolean;
  /** Invited from Photographers4U and not accepted yet. */
  pendingInvite: boolean;
  fromP4uInvite: boolean;
};

function shareText(row: TeamAccessRow, studioName: string, origin: string) {
  const level = studioAccessLabels[row.accessLevel];
  const how = row.fromP4uInvite
    ? "with your Photographers4U account"
    : row.phone
      ? `with your mobile number ${row.phone} (OTP on WhatsApp)`
      : `with ${row.email}`;
  return [
    `Hi ${row.name}, you now have ${level} access to ${studioName} on P4U Studio.`,
    `Log in ${how}: ${origin}/login?callbackUrl=/studio`,
  ].join("\n");
}

function AccessRow({
  row,
  studioName,
  origin,
}: {
  row: TeamAccessRow;
  studioName: string;
  origin: string;
}) {
  const router = useRouter();
  const [level, setLevel] = useState(row.accessLevel);
  const [saving, setSaving] = useState(false);
  const canLogIn = row.fromP4uInvite || !!row.phone || !!row.email;

  async function change(next: StudioAccessLevel) {
    const previous = level;
    setLevel(next);
    setSaving(true);
    try {
      const response = await apiClient.studio.members[":id"].access.$patch({
        param: { id: row.id },
        json: { accessLevel: next },
      });
      const { errorMessage } = await readApiResponse(response);
      if (!response.ok) {
        setLevel(previous);
        toast.error(errorMessage ?? "Couldn't change access.");
        return;
      }
      toast.success(
        next === "none"
          ? `${row.name} can no longer log in`
          : `${row.name} is now ${studioAccessLabels[next]}`,
      );
      router.refresh();
    } catch {
      setLevel(previous);
      toast.error("Network error. Please try again.");
    } finally {
      setSaving(false);
    }
  }

  return (
    <li className="flex flex-col gap-3 px-4 py-4 sm:flex-row sm:items-center sm:gap-4 sm:px-5">
      <div className="min-w-0 flex-1">
        <div className="flex flex-wrap items-center gap-2">
          <p className="truncate font-medium text-slate-950">{row.name}</p>
          <span className="text-xs text-muted-foreground">{row.jobLabel}</span>
        </div>
        <p className="mt-0.5 truncate text-sm text-muted-foreground">
          {row.fromP4uInvite
            ? "Logs in with their Photographers4U account"
            : row.phone || row.email
              ? `Logs in with ${row.phone ?? row.email}`
              : "No mobile or email on file"}
        </p>
        <div className="mt-1.5 flex flex-wrap gap-1.5">
          {row.pendingInvite ? (
            <Pill
              className="bg-amber-50 text-amber-700 ring-amber-200"
              dotClassName="bg-amber-500"
            >
              Invite not accepted
            </Pill>
          ) : level === "none" ? null : row.linked ? (
            <Pill
              className="bg-emerald-50 text-emerald-700 ring-emerald-200"
              dotClassName="bg-emerald-500"
            >
              Has logged in
            </Pill>
          ) : (
            <Pill
              className="bg-slate-50 text-slate-600 ring-slate-200"
              dotClassName="bg-slate-400"
            >
              Waiting for first login
            </Pill>
          )}
        </div>
      </div>

      <div className="flex items-center gap-2">
        {level !== "none" && row.phone ? (
          <Button asChild variant="outline" size="sm">
            <a
              href={whatsappLink(row.phone, shareText(row, studioName, origin))}
              target="_blank"
              rel="noreferrer"
            >
              <MessageCircle className="size-4" />
              Send login
            </a>
          </Button>
        ) : null}
        <Select
          value={level}
          disabled={saving || row.pendingInvite || !canLogIn}
          onValueChange={(value) => void change(value as StudioAccessLevel)}
        >
          <SelectTrigger className="w-36" aria-label={`Access for ${row.name}`}>
            <SelectValue />
          </SelectTrigger>
          <SelectContent align="end">
            {studioAccessLevelValues.map((value) => (
              <SelectItem key={value} value={value}>
                {studioAccessLabels[value]}
              </SelectItem>
            ))}
          </SelectContent>
        </Select>
      </div>
    </li>
  );
}

export function TeamAccessSettings({
  rows,
  studioName,
  origin,
}: {
  rows: TeamAccessRow[];
  studioName: string;
  /** Site origin for the login link in the WhatsApp message. */
  origin: string;
}) {
  return (
    <div className="max-w-3xl space-y-4">
      <StudioCard className="p-5">
        <div className="flex items-start gap-3">
          <span className="flex size-9 shrink-0 items-center justify-center rounded-xl bg-primary/10 text-primary">
            <ShieldCheck className="size-4" />
          </span>
          <div className="space-y-2 text-sm">
            <p className="font-medium text-slate-950">
              Give your team their own login
            </p>
            <p className="text-muted-foreground">
              They log in with the mobile number or email on their team entry
              and only see what their access allows. Money details stay with you
              and your managers.
            </p>
            <dl className="grid gap-1.5 pt-1 sm:grid-cols-[6rem_1fr]">
              {studioAccessLevelValues.map((value) => (
                <div key={value} className="contents">
                  <dt className="font-medium text-slate-900">
                    {studioAccessLabels[value]}
                  </dt>
                  <dd className="text-muted-foreground">
                    {studioAccessDescriptions[value]}
                  </dd>
                </div>
              ))}
            </dl>
          </div>
        </div>
      </StudioCard>

      <StudioCard className="overflow-hidden">
        {rows.length === 0 ? (
          <EmptyState
            icon={Users}
            title="No team members yet"
            description="Add your crew on the Team page, then give them access here."
            action={
              <Button asChild size="sm">
                <Link href="/studio/team">Go to Team</Link>
              </Button>
            }
          />
        ) : (
          <ul className="divide-y divide-slate-100">
            {rows.map((row) => (
              <AccessRow
                key={row.id}
                row={row}
                studioName={studioName}
                origin={origin}
              />
            ))}
          </ul>
        )}
      </StudioCard>
    </div>
  );
}
