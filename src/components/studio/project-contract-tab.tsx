"use client";

import {
  AlertTriangle,
  Check,
  CheckCircle2,
  ChevronRight,
  Circle,
  Dices,
  Link2,
  Loader2,
  Pencil,
  Send,
  X,
} from "lucide-react";
import type { Route } from "next";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { useEffect, useId, useState } from "react";
import { toast } from "sonner";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Textarea } from "@/components/ui/textarea";
import { apiClient } from "@/lib/api-client";
import { readApiResponse } from "@/lib/api-response";
import { formatDay } from "@/lib/studio";
import {
  type ContractSection,
  contractSectionsFor,
} from "@/lib/studio-contract";
import { cn } from "@/lib/utils";
import type { ContractStatus, ProjectContractInput } from "@/zod/schema/studio";
import { ConfirmAction } from "./confirm-action";
import { ShareLink } from "./share-link";
import { useStudioAction } from "./studio-form";
import { StudioCard } from "./studio-ui";

export function ProjectContractTab({
  projectId,
  visible: savedVisible,
  requireSignature: savedRequire,
  terms: savedTerms,
  signature,
  pin: savedPin,
  portalToken,
  clientName,
  clientPhone,
  studioName,
  contractTemplate,
  nextHref,
  status,
  sentAt,
  viewedAt,
  clientEmail,
}: {
  projectId: string;
  visible: boolean;
  requireSignature: boolean;
  terms: string | null;
  signature: { name: string; signedAt: Date; terms: string | null } | null;
  pin: string | null;
  portalToken: string | null;
  clientName: string;
  clientPhone: string | null;
  studioName: string;
  /** The studio's own clauses (Settings -> Contract), if it has any. */
  contractTemplate: ContractSection[] | null;
  nextHref: string;
  status: ContractStatus;
  sentAt: Date | null;
  viewedAt: Date | null;
  clientEmail: string | null;
}) {
  const router = useRouter();
  const pinId = useId();
  const termsId = useId();
  const [visible, setVisible] = useState(savedVisible);
  const [requireSignature, setRequireSignature] = useState(savedRequire);
  const [editing, setEditing] = useState(false);
  const [terms, setTerms] = useState(savedTerms ?? "");
  const [pin, setPin] = useState(savedPin ?? "");
  const [token, setToken] = useState(portalToken);
  const [saving, setSaving] = useState<string | null>(null);
  const { run, isPending: creatingLink } = useStudioAction();
  const { run: send, isPending: sending } = useStudioAction();

  useEffect(() => setVisible(savedVisible), [savedVisible]);
  useEffect(() => setRequireSignature(savedRequire), [savedRequire]);
  useEffect(() => setPin(savedPin ?? ""), [savedPin]);

  async function patch(
    json: ProjectContractInput,
    key: string,
    success?: string,
  ) {
    setSaving(key);
    try {
      const response = await apiClient.studio.projects[":id"].contract.$patch({
        param: { id: projectId },
        json,
      });
      if (!response.ok) {
        const { errorMessage } = await readApiResponse(response);
        toast.error(errorMessage ?? "Couldn't save.");
        return false;
      }
      if (success) toast.success(success);
      router.refresh();
      return true;
    } catch {
      toast.error("Network error. Please try again.");
      return false;
    } finally {
      setSaving(null);
    }
  }

  const termsChangedSinceSigning =
    signature && (signature.terms ?? "") !== (savedTerms ?? "");
  const pinDirty = pin !== (savedPin ?? "");

  return (
    <StudioCard className="p-5 sm:p-6">
      <div className="flex items-center justify-between gap-3">
        <h2 className="font-semibold text-slate-950">Contract</h2>
        <Button
          variant="outline"
          size="sm"
          onClick={() => {
            setTerms(savedTerms ?? "");
            setEditing((value) => !value);
          }}
        >
          {editing ? <X /> : <Pencil />}
          {editing ? "Close" : "Edit"}
        </Button>
      </div>

      <ContractProgress
        status={status}
        sentAt={sentAt}
        viewedAt={viewedAt}
        signedAt={signature?.signedAt ?? null}
      />

      {visible && status !== "accepted" && (
        <div className="mt-4 flex flex-wrap items-center gap-2">
          <Button
            disabled={sending || !clientEmail}
            onClick={() =>
              send<{ token: string; emailed: boolean }>(
                () =>
                  apiClient.studio.requests.contract[":id"].send.$post({
                    param: { id: projectId },
                  }),
                {
                  success: `Contract emailed to ${clientEmail}`,
                  onSuccess: ({ token: created }) => setToken(created),
                },
              )
            }
          >
            {sending ? <Loader2 className="animate-spin" /> : <Send />}
            {sentAt ? "Email it again" : "Email contract to client"}
          </Button>
          <span className="text-xs text-muted-foreground">
            {clientEmail
              ? `Goes to ${clientEmail}. Or share the link on WhatsApp below.`
              : "Add the client's email to the project to email it, or share the link on WhatsApp below."}
          </span>
        </div>
      )}

      <div className="mt-5 space-y-3">
        <SwitchRow
          title="Show contract"
          description="The contract is visible to the client in their portal."
          checked={visible}
          busy={saving === "visible"}
          onToggle={async () => {
            const next = !visible;
            setVisible(next);
            if (!(await patch({ visible: next }, "visible"))) setVisible(!next);
          }}
        />
        <SwitchRow
          title="Require contract signature"
          description="Client must sign before team, deliverables and the WhatsApp group unlock in their portal."
          checked={requireSignature}
          disabled={!visible}
          busy={saving === "require"}
          onToggle={async () => {
            const next = !requireSignature;
            setRequireSignature(next);
            if (!(await patch({ requireSignature: next }, "require"))) {
              setRequireSignature(!next);
            }
          }}
        />
      </div>

      <div className="mt-3 rounded-xl border border-slate-200 bg-slate-50/70 p-4">
        <h3 className="text-sm font-semibold text-slate-900">
          Shareable client link
        </h3>
        <p className="mt-0.5 text-xs text-muted-foreground">
          Share this link with your client to show them the project details and
          contract.
        </p>
        <div className="mt-3 max-w-xl">
          {token ? (
            <ShareLink
              path={`/portal/${token}`}
              phone={clientPhone}
              message={`Hi ${clientName}! Here's your ${studioName} project portal: schedule, contract, payments and deliverables.${savedPin ? " I'll send your PIN in a separate message." : ""}`}
            />
          ) : (
            <Button
              variant="outline"
              disabled={creatingLink}
              onClick={() =>
                run<{ token: string }>(
                  () =>
                    apiClient.studio.requests.portal[":id"].$post({
                      param: { id: projectId },
                    }),
                  { onSuccess: ({ token: created }) => setToken(created) },
                )
              }
            >
              {creatingLink ? <Loader2 className="animate-spin" /> : <Link2 />}
              Create client link
            </Button>
          )}
        </div>

        <div className="mt-4 border-t border-slate-200 pt-4">
          <label
            htmlFor={pinId}
            className="text-sm font-semibold text-slate-900"
          >
            Portal PIN
          </label>
          <p className="mt-0.5 text-xs text-muted-foreground">
            Clients must enter this PIN to open the portal. Leave it empty to
            let anyone with the link in.
          </p>
          <div className="mt-3 flex flex-wrap items-center gap-2">
            <Input
              id={pinId}
              inputMode="numeric"
              autoComplete="off"
              value={pin}
              onChange={(e) =>
                setPin(e.target.value.replace(/\D/g, "").slice(0, 4))
              }
              placeholder="----"
              className="h-11 w-28 bg-white text-center font-mono text-lg font-semibold tracking-[0.4em]"
            />
            <Button
              type="button"
              variant="outline"
              size="sm"
              onClick={() =>
                setPin(
                  String(Math.floor(Math.random() * 10_000)).padStart(4, "0"),
                )
              }
            >
              <Dices />
              Generate
            </Button>
            {pinDirty && (
              <Button
                size="sm"
                disabled={
                  (pin.length > 0 && pin.length < 4) || saving === "pin"
                }
                onClick={() =>
                  patch(
                    { pin: pin || null },
                    "pin",
                    pin ? "PIN saved" : "PIN removed",
                  )
                }
              >
                {saving === "pin" && <Loader2 className="animate-spin" />}
                {pin ? "Save PIN" : "Remove PIN"}
              </Button>
            )}
            {!pinDirty &&
              (savedPin ? (
                <span className="flex items-center gap-3">
                  <span className="flex items-center gap-1 text-xs font-medium text-emerald-600">
                    <Check className="size-3.5" />
                    PIN active
                  </span>
                  {/* Sent separately from the link, so a forwarded link
                      alone doesn't open the portal. */}
                  <button
                    type="button"
                    className="text-xs font-medium text-primary hover:underline"
                    onClick={() =>
                      navigator.clipboard
                        .writeText(
                          `Your ${studioName} portal PIN is ${savedPin}`,
                        )
                        .then(() => toast.success("PIN message copied"))
                    }
                  >
                    Copy PIN message
                  </button>
                </span>
              ) : (
                <span className="text-xs text-muted-foreground">
                  No PIN set
                </span>
              ))}
          </div>
          {savedPin && pinDirty && (
            <p className="mt-2 text-xs text-amber-700">
              Changing the PIN signs the client out until they enter the new
              one.
            </p>
          )}
        </div>
      </div>

      <div className="mt-5 space-y-2 text-sm">
        <p className="flex items-center gap-2 font-medium text-slate-900">
          <span className="size-1.5 rounded-full bg-emerald-500" />
          Standard contract included
        </p>
        {!editing &&
          (savedTerms ? (
            <p className="line-clamp-3 whitespace-pre-line text-muted-foreground">
              {savedTerms}
            </p>
          ) : (
            <p className="text-xs text-muted-foreground">No additional terms</p>
          ))}

        {signature ? (
          <div className="flex flex-wrap items-center gap-x-3 gap-y-1 pt-1">
            <span className="flex items-center gap-1.5 text-sm font-medium text-emerald-700">
              <CheckCircle2 className="size-4" />
              Signed by {signature.name} on {formatDay(signature.signedAt)}
            </span>
            {termsChangedSinceSigning && (
              <span className="flex items-center gap-1 text-xs text-amber-700">
                <AlertTriangle className="size-3.5" />
                Terms changed after signing
              </span>
            )}
            <ConfirmAction
              trigger={
                <Button variant="ghost" size="sm" className="h-7 text-xs">
                  Ask to sign again
                </Button>
              }
              title="Ask the client to sign again?"
              description="Their current signature is cleared and they'll sign the latest terms in the portal."
              confirmLabel="Clear signature"
              success="Signature cleared"
              request={() =>
                apiClient.studio.projects[":id"].contract.$patch({
                  param: { id: projectId },
                  json: { resetSignature: true },
                })
              }
            />
          </div>
        ) : (
          visible &&
          requireSignature && (
            <p className="pt-1 text-xs font-medium text-amber-700">
              Waiting for the client to sign in their portal.
            </p>
          )
        )}
      </div>

      {editing && (
        <div className="mt-5 space-y-4 rounded-xl border border-slate-200 p-4">
          <details className="rounded-lg bg-slate-50 px-3 py-2">
            <summary className="cursor-pointer text-sm font-medium text-slate-800">
              View the contract clauses
            </summary>
            <div className="mt-3 space-y-3 text-sm">
              {contractSectionsFor({
                studioName,
                clientName,
                template: contractTemplate,
              }).map((section) => (
                <div key={section.title}>
                  <p className="font-medium text-slate-900">{section.title}</p>
                  <p className="mt-0.5 text-muted-foreground">{section.body}</p>
                </div>
              ))}
            </div>
          </details>
          <div>
            <label
              htmlFor={termsId}
              className="text-[11px] font-semibold uppercase tracking-wider text-slate-500"
            >
              Additional terms
            </label>
            <Textarea
              id={termsId}
              value={terms}
              onChange={(e) => setTerms(e.target.value)}
              rows={6}
              maxLength={10_000}
              placeholder="e.g. Travel and stay outside the city are paid by the client. Album design changes are limited to two rounds."
              className="mt-1.5"
            />
          </div>
          <div className="flex justify-end gap-2">
            <Button variant="outline" onClick={() => setEditing(false)}>
              Cancel
            </Button>
            <Button
              disabled={saving === "terms"}
              onClick={async () => {
                if (await patch({ terms }, "terms", "Contract saved")) {
                  setEditing(false);
                }
              }}
            >
              {saving === "terms" && <Loader2 className="animate-spin" />}
              Save terms
            </Button>
          </div>
        </div>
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

function SwitchRow({
  title,
  description,
  checked,
  disabled,
  busy,
  onToggle,
}: {
  title: string;
  description: string;
  checked: boolean;
  disabled?: boolean;
  busy?: boolean;
  onToggle: () => void;
}) {
  return (
    <div
      className={cn(
        "flex items-center gap-3 rounded-xl border border-slate-200 bg-slate-50/70 px-4 py-3",
        disabled && "opacity-60",
      )}
    >
      <button
        type="button"
        role="switch"
        aria-checked={checked}
        aria-label={title}
        onClick={onToggle}
        disabled={disabled || busy}
        className={cn(
          "relative inline-flex h-6 w-11 shrink-0 items-center rounded-full transition-colors focus-visible:ring-3 focus-visible:ring-ring/50 focus-visible:outline-none",
          checked ? "bg-primary" : "bg-slate-300",
        )}
      >
        <span
          className={cn(
            "inline-block size-5 rounded-full bg-white shadow transition-transform",
            checked ? "translate-x-5.5" : "translate-x-0.5",
          )}
        />
      </button>
      <div className="min-w-0">
        <p className="text-sm font-medium text-slate-900">{title}</p>
        <p className="text-xs text-muted-foreground">{description}</p>
      </div>
    </div>
  );
}

const STEPS: { status: ContractStatus; label: string }[] = [
  { status: "sent", label: "Sent" },
  { status: "viewed", label: "Opened" },
  { status: "accepted", label: "Signed" },
];
const ORDER: ContractStatus[] = ["pending", "sent", "viewed", "accepted"];

/** Sent → opened → signed, with when each happened. */
function ContractProgress({
  status,
  sentAt,
  viewedAt,
  signedAt,
}: {
  status: ContractStatus;
  sentAt: Date | null;
  viewedAt: Date | null;
  signedAt: Date | null;
}) {
  const reached = ORDER.indexOf(status);
  const when: Record<string, Date | null> = {
    sent: sentAt,
    viewed: viewedAt,
    accepted: signedAt,
  };
  return (
    <ol className="mt-4 grid grid-cols-3 gap-2" aria-label="Contract progress">
      {STEPS.map((step) => {
        const done = ORDER.indexOf(step.status) <= reached;
        const at = when[step.status];
        return (
          <li
            key={step.status}
            className={cn(
              "rounded-lg border px-3 py-2",
              done
                ? "border-emerald-200 bg-emerald-50/60"
                : "border-slate-200 bg-slate-50/60",
            )}
          >
            <p
              className={cn(
                "flex items-center gap-1.5 text-xs font-semibold",
                done ? "text-emerald-700" : "text-slate-500",
              )}
            >
              {done ? (
                <CheckCircle2 className="size-3.5" />
              ) : (
                <Circle className="size-3.5" />
              )}
              {step.label}
            </p>
            <p className="mt-0.5 text-[11px] text-muted-foreground">
              {done && at ? formatDay(at, "short") : done ? "Done" : "Not yet"}
            </p>
          </li>
        );
      })}
    </ol>
  );
}
