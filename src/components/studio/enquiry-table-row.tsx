"use client";

import { CalendarPlus, ChevronRight, Mail, Phone } from "lucide-react";
import type { Route } from "next";
import Link from "next/link";
import type * as React from "react";
import { useId, useState } from "react";
import { WhatsAppGlyph } from "@/components/brand-icons";
import { Button } from "@/components/ui/button";
import { formatPhoneNumber, normalizePhoneNumber } from "@/lib/phone";
import {
  dateToKey,
  enquiryChannelLabels,
  enquirySourceLabels,
  followUpModeLabels,
  followUpState,
  followUpStateLabels,
  followUpStateStyles,
  formatDay,
  formatInr,
  formatQuoteNumber,
  nextFollowUp,
  quotationStatusLabels,
  quotationStatusStyles,
  shootTypeLabels,
  todayKey,
  whatsappLink,
} from "@/lib/studio";
import { cn } from "@/lib/utils";
import type {
  StudioEnquiryRecord,
  StudioMemberRecord,
} from "@/server/db/dal/studio";
import type {
  StudioQuoteSettings,
  StudioQuoteTemplate,
} from "@/server/db/schema";
import {
  type EnquiryQuoteSummary,
  EnquiryRowActions,
  EnquiryStatusSelect,
} from "./enquiry-row-actions";
import {
  DeleteFollowUpButton,
  FollowUpResultDialog,
  ScheduleFollowUpDialog,
} from "./follow-up-dialogs";
import { Pill, Td } from "./studio-ui";

const COLUMN_COUNT = 9;

/**
 * One enquiry in the Studio table. Clicking the row (anywhere except its
 * buttons and menus) expands a details panel underneath.
 */
export function EnquiryTableRow({
  enquiry,
  assignedName,
  members,
  quotes,
  quoteSettings,
  quoteTemplates,
  studioName,
}: {
  enquiry: StudioEnquiryRecord;
  assignedName: string | null;
  members: Pick<StudioMemberRecord, "id" | "name">[];
  /** Every quote on this enquiry, newest first. */
  quotes: EnquiryQuoteSummary[];
  quoteSettings: StudioQuoteSettings;
  quoteTemplates: StudioQuoteTemplate[];
  studioName: string;
}) {
  const [open, setOpen] = useState(false);
  const quote = quotes[0] ?? null;
  const today = todayKey();
  const pending = nextFollowUp(enquiry.followUps);
  const pendingState = pending ? followUpState(pending, today) : null;
  const closed = enquiry.status === "booked" || enquiry.status === "lost";
  const history = [...(enquiry.followUps ?? [])].sort(
    (a, b) => b.dueAt.getTime() - a.dueAt.getTime(),
  );
  const taken = history.filter((f) => f.status === "done").length;
  const detailsId = useId();
  const phone = normalizePhoneNumber(enquiry.contact);

  function handleRowClick(event: React.MouseEvent<HTMLTableRowElement>) {
    const target = event.target as HTMLElement;
    // Menus render in portals: React still bubbles their clicks here, but
    // they aren't inside the row in the DOM.
    if (!event.currentTarget.contains(target)) return;
    if (target.closest("a, button, input, select, textarea, [role]")) return;
    if (window.getSelection()?.toString()) return;
    setOpen((value) => !value);
  }

  return (
    <>
      <tr
        onClick={handleRowClick}
        className={cn(
          "cursor-pointer transition-colors hover:bg-slate-50/60",
          open && "bg-slate-50/80 hover:bg-slate-50/80 [&>td]:border-b-0",
        )}
      >
        <Td className="whitespace-nowrap text-muted-foreground">
          <button
            type="button"
            onClick={() => setOpen((value) => !value)}
            aria-expanded={open}
            aria-controls={detailsId}
            aria-label={open ? "Hide details" : "Show details"}
            className="-ml-1 mr-1 inline-flex size-5 items-center justify-center rounded-sm align-middle text-slate-400 hover:bg-slate-200/70 hover:text-slate-700"
          >
            <ChevronRight
              className={cn("size-4 transition-transform", open && "rotate-90")}
            />
          </button>
          {formatDay(enquiry.receivedAt, "short")}
        </Td>
        <Td>
          <div className="font-medium text-slate-950">{enquiry.name}</div>
          <div className="whitespace-nowrap text-xs text-muted-foreground tabular-nums">
            {phone ? formatPhoneNumber(phone) : enquiry.contact}
          </div>
        </Td>
        <Td>
          <div>
            {enquiry.shootType ? shootTypeLabels[enquiry.shootType] : "—"}
          </div>
          <div className="text-xs text-muted-foreground">
            {[enquiry.eventDate && formatDay(enquiry.eventDate), enquiry.venue]
              .filter(Boolean)
              .join(" · ")}
          </div>
        </Td>
        <Td>
          <div className="text-muted-foreground">
            {enquirySourceLabels[enquiry.source]}
          </div>
          {(enquiry.channel && enquiry.channel !== "manual") ||
          enquiry.campaign ? (
            <div className="mt-0.5 flex flex-wrap gap-1">
              {enquiry.channel && enquiry.channel !== "manual" && (
                <Pill className="bg-primary/5 px-1.5 text-[10px] text-primary ring-primary/15">
                  {enquiryChannelLabels[enquiry.channel]}
                </Pill>
              )}
              {enquiry.campaign && (
                <Pill className="bg-slate-100 px-1.5 text-[10px] text-slate-600 ring-slate-500/10">
                  #{enquiry.campaign}
                </Pill>
              )}
            </div>
          ) : null}
        </Td>
        <Td className="text-right tabular-nums">
          {quote ? (
            <>
              <div className="font-medium text-slate-900">
                {formatInr(quote.total)}
              </div>
              <div className="text-xs text-muted-foreground">
                {quotationStatusLabels[quote.status]}
              </div>
            </>
          ) : (
            <>
              <div>{formatInr(enquiry.budget)}</div>
              {enquiry.budget ? (
                <div className="text-xs text-muted-foreground">budget</div>
              ) : null}
            </>
          )}
        </Td>
        <Td className="whitespace-nowrap">
          {pending && pendingState ? (
            <>
              <Pill className={followUpStateStyles[pendingState]}>
                {pendingState === "upcoming"
                  ? formatDay(pending.dueAt, "short")
                  : pendingState === "overdue"
                    ? `Overdue · ${formatDay(pending.dueAt, "short")}`
                    : "Today"}
              </Pill>
              <div className="mt-0.5 text-xs text-muted-foreground">
                {followUpModeLabels[pending.mode]}
                {taken > 0 && ` · ${taken} done`}
              </div>
            </>
          ) : (
            <span className="text-xs text-muted-foreground">
              {taken > 0 ? `${taken} done` : closed ? "—" : "None set"}
            </span>
          )}
        </Td>
        <Td className="text-muted-foreground">{assignedName ?? "—"}</Td>
        <Td>
          <EnquiryStatusSelect enquiry={enquiry} />
        </Td>
        <Td>
          <EnquiryRowActions
            enquiry={enquiry}
            members={members}
            quote={quote}
            quoteSettings={quoteSettings}
            quoteTemplates={quoteTemplates}
            studioName={studioName}
          />
        </Td>
      </tr>

      {open && (
        <tr id={detailsId} className="bg-slate-50/80">
          <Td colSpan={COLUMN_COUNT} className="pt-0 pb-5">
            <div className="ml-6 grid gap-x-8 gap-y-4 rounded-lg border border-slate-200 bg-white p-4 sm:grid-cols-2 lg:grid-cols-4">
              <Detail label="Received">{formatDay(enquiry.receivedAt)}</Detail>
              <Detail label="Email">
                {enquiry.email ? (
                  <a
                    href={`mailto:${enquiry.email}`}
                    className="text-primary hover:underline"
                  >
                    {enquiry.email}
                  </a>
                ) : null}
              </Detail>
              <Detail label="Shoot type">
                {enquiry.shootType ? shootTypeLabels[enquiry.shootType] : null}
              </Detail>
              <Detail label="Event date">
                {enquiry.eventDate ? formatDay(enquiry.eventDate) : null}
              </Detail>
              <Detail label="Venue">{enquiry.venue}</Detail>
              <Detail label="Guests">
                {enquiry.guests ? enquiry.guests.toLocaleString("en-IN") : null}
              </Detail>
              <Detail label="Budget">
                {enquiry.budget ? formatInr(enquiry.budget) : null}
              </Detail>
              <Detail label="Campaign">
                {enquiry.campaign ? `#${enquiry.campaign}` : null}
              </Detail>
              <Detail label="Notes" className="sm:col-span-2 lg:col-span-4">
                {enquiry.notes ? (
                  <span className="whitespace-pre-wrap">{enquiry.notes}</span>
                ) : null}
              </Detail>

              {quotes.length > 0 && (
                <div className="sm:col-span-2 lg:col-span-4">
                  <p className="text-[11px] font-medium uppercase tracking-wide text-slate-500">
                    Quotes sent ({quotes.length})
                  </p>
                  <ul className="mt-2 divide-y divide-slate-100 rounded-lg border border-slate-200">
                    {quotes.map((row, index) => (
                      <li
                        key={row.id}
                        className={cn(
                          "flex flex-wrap items-center gap-x-3 gap-y-1 px-3 py-2 text-sm",
                          index > 0 && "text-muted-foreground",
                        )}
                      >
                        <Link
                          href={`/studio/quotations/${row.id}` as Route}
                          className="font-medium text-primary hover:underline"
                        >
                          {formatQuoteNumber(row.number)}
                        </Link>
                        <span>
                          {row.revision > 1
                            ? `Revision ${row.revision}`
                            : "First quote"}
                        </span>
                        <span className="tabular-nums font-medium text-slate-900">
                          {formatInr(row.total)}
                        </span>
                        <span>{formatDay(row.createdAt, "short")}</span>
                        <Pill
                          className={
                            index === 0
                              ? quotationStatusStyles[row.status]
                              : "bg-slate-100 text-slate-500 ring-slate-500/10"
                          }
                        >
                          {index === 0
                            ? quotationStatusLabels[row.status]
                            : "Replaced"}
                        </Pill>
                        {index === 0 && phone && (
                          <a
                            href={whatsappLink(
                              phone,
                              `Hi ${enquiry.name}, here's your ${row.revision > 1 ? "revised " : ""}quotation from ${studioName}: ${typeof window === "undefined" ? "" : window.location.origin}/q/${row.token}`,
                            )}
                            target="_blank"
                            rel="noopener noreferrer"
                            className="ml-auto inline-flex items-center gap-1 text-xs font-medium text-emerald-700 hover:underline"
                          >
                            <WhatsAppGlyph className="size-3.5" />
                            Resend
                          </a>
                        )}
                      </li>
                    ))}
                  </ul>
                </div>
              )}

              <div className="sm:col-span-2 lg:col-span-4">
                <div className="flex items-center justify-between gap-2">
                  <p className="text-[11px] font-medium uppercase tracking-wide text-slate-500">
                    Follow-ups
                  </p>
                  {!closed && (
                    <ScheduleFollowUpDialog
                      enquiryId={enquiry.id}
                      clientName={enquiry.name}
                      trigger={
                        <Button variant="ghost" size="sm" className="h-7">
                          <CalendarPlus />
                          Schedule
                        </Button>
                      }
                    />
                  )}
                </div>
                {history.length === 0 ? (
                  <p className="mt-1 text-sm text-muted-foreground">
                    No follow-ups yet.
                  </p>
                ) : (
                  <ol className="mt-2 space-y-2 border-l border-slate-200 pl-4">
                    {history.map((followUp) => {
                      const state = followUpState(followUp, today);
                      return (
                        <li key={followUp.id} className="relative text-sm">
                          <span className="absolute top-1.5 -left-[21px] size-2.5 rounded-full border-2 border-white bg-slate-300" />
                          <div className="flex flex-wrap items-center gap-2">
                            <span className="font-medium text-slate-900">
                              {formatDay(dateToKey(followUp.dueAt), "weekday")}
                              {followUp.time && ` · ${followUp.time}`}
                            </span>
                            <span className="text-muted-foreground">
                              {followUpModeLabels[followUp.mode]}
                            </span>
                            <Pill className={followUpStateStyles[state]}>
                              {followUpStateLabels[state]}
                            </Pill>
                            {followUp.status === "scheduled" && (
                              <FollowUpResultDialog
                                enquiryId={enquiry.id}
                                clientName={enquiry.name}
                                followUp={followUp}
                                trigger={
                                  <Button variant="outline" size="xs">
                                    Log result
                                  </Button>
                                }
                              />
                            )}
                            <DeleteFollowUpButton
                              enquiryId={enquiry.id}
                              followUpId={followUp.id}
                            />
                          </div>
                          {followUp.note && (
                            <p className="text-muted-foreground">
                              {followUp.note}
                            </p>
                          )}
                          {followUp.outcome && (
                            <p className="whitespace-pre-wrap text-slate-700">
                              → {followUp.outcome}
                            </p>
                          )}
                        </li>
                      );
                    })}
                  </ol>
                )}
              </div>

              {(phone || enquiry.email) && (
                <div className="flex flex-wrap gap-2 sm:col-span-2 lg:col-span-4">
                  {phone && (
                    <ContactButton href={`tel:${phone}`} icon={Phone}>
                      Call
                    </ContactButton>
                  )}
                  {phone && (
                    <ContactButton
                      href={`https://wa.me/${phone.replace(/\D/g, "")}`}
                      icon={WhatsAppGlyph}
                      external
                    >
                      WhatsApp
                    </ContactButton>
                  )}
                  {enquiry.email && (
                    <ContactButton href={`mailto:${enquiry.email}`} icon={Mail}>
                      Email
                    </ContactButton>
                  )}
                </div>
              )}
            </div>
          </Td>
        </tr>
      )}
    </>
  );
}

function Detail({
  label,
  className,
  children,
}: {
  label: string;
  className?: string;
  children: React.ReactNode;
}) {
  return (
    <div className={className}>
      <p className="text-[11px] font-medium uppercase tracking-wide text-slate-500">
        {label}
      </p>
      <div className="mt-0.5 text-sm text-slate-900">
        {children ?? <span className="text-muted-foreground">—</span>}
      </div>
    </div>
  );
}

function ContactButton({
  href,
  icon: Icon,
  external,
  children,
}: {
  href: string;
  icon: React.ComponentType<{ className?: string }>;
  external?: boolean;
  children: React.ReactNode;
}) {
  return (
    <a
      href={href}
      {...(external ? { target: "_blank", rel: "noopener noreferrer" } : {})}
      className="inline-flex items-center gap-1.5 rounded-full border border-slate-200 bg-white px-3 py-1.5 text-xs font-medium text-slate-700 transition-colors hover:border-slate-300 hover:bg-slate-50"
    >
      <Icon className="size-3.5" />
      {children}
    </a>
  );
}
