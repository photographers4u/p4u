"use client";

import { ChevronRight, Mail, Phone } from "lucide-react";
import type * as React from "react";
import { useId, useState } from "react";
import { WhatsAppGlyph } from "@/components/brand-icons";
import { formatPhoneNumber, normalizePhoneNumber } from "@/lib/phone";
import {
  enquiryChannelLabels,
  enquirySourceLabels,
  formatDay,
  formatInr,
  shootTypeLabels,
} from "@/lib/studio";
import { cn } from "@/lib/utils";
import type {
  StudioEnquiryRecord,
  StudioMemberRecord,
} from "@/server/db/dal/studio";
import { EnquiryRowActions, EnquiryStatusSelect } from "./enquiry-row-actions";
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
}: {
  enquiry: StudioEnquiryRecord;
  assignedName: string | null;
  members: Pick<StudioMemberRecord, "id" | "name">[];
}) {
  const [open, setOpen] = useState(false);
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
        <Td className="font-medium text-slate-950">{enquiry.name}</Td>
        <Td className="whitespace-nowrap text-slate-700 tabular-nums">
          {phone ? formatPhoneNumber(phone) : enquiry.contact}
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
        <Td className="text-right tabular-nums">{formatInr(enquiry.budget)}</Td>
        <Td className="text-muted-foreground">{assignedName ?? "—"}</Td>
        <Td>
          <EnquiryStatusSelect enquiry={enquiry} />
        </Td>
        <Td>
          <EnquiryRowActions enquiry={enquiry} members={members} />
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
