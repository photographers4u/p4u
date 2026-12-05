"use client";

import {
  ArrowRight,
  CalendarPlus,
  FileText,
  FolderOpen,
  Pencil,
  PhoneCall,
  Trash2,
} from "lucide-react";
import type { Route } from "next";
import Link from "next/link";
import { Button } from "@/components/ui/button";
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@/components/ui/select";
import { apiClient } from "@/lib/api-client";
import {
  enquiryStatusLabels,
  enquiryStatusStyles,
  nextFollowUp,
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
  type EnquiryStatus,
  enquiryStatusValues,
  type QuotationStatus,
} from "@/zod/schema/studio";
import { BookEnquiryDialog } from "./book-enquiry-dialog";
import { ConfirmAction } from "./confirm-action";
import { EnquirySheet } from "./enquiry-sheet";
import {
  FollowUpResultDialog,
  ScheduleFollowUpDialog,
} from "./follow-up-dialogs";
import { QuickQuoteDialog } from "./quick-quote-dialog";
import { useStudioAction } from "./studio-form";

export function EnquiryStatusSelect({
  enquiry,
}: {
  enquiry: StudioEnquiryRecord;
}) {
  const { run, isPending } = useStudioAction();
  const style = enquiryStatusStyles[enquiry.status];

  return (
    <Select
      value={enquiry.status}
      disabled={isPending}
      onValueChange={(status) =>
        run(() =>
          apiClient.studio.enquiries[":id"].status.$patch({
            param: { id: enquiry.id },
            json: { status: status as EnquiryStatus },
          }),
        )
      }
    >
      <SelectTrigger
        size="sm"
        className={cn(
          "h-7 w-fit gap-1.5 rounded-full border-0 px-2.5 text-xs font-medium ring-1 ring-inset",
          style.pill,
        )}
      >
        <span className={cn("size-1.5 rounded-full", style.dot)} />
        <SelectValue />
      </SelectTrigger>
      <SelectContent>
        {enquiryStatusValues.map((status) => (
          <SelectItem key={status} value={status}>
            {enquiryStatusLabels[status]}
          </SelectItem>
        ))}
      </SelectContent>
    </Select>
  );
}

export type EnquiryQuoteSummary = {
  id: string;
  token: string;
  number: number;
  total: number;
  status: QuotationStatus;
  revision: number;
  createdAt: Date;
  items: { description: string; quantity: number; unitPrice: number }[];
  discount: number;
  taxPercent: number;
};

/**
 * Next steps for a lead: send (or revise) the quote, log / schedule the
 * follow-up, book it, or open its project.
 */
export function EnquiryRowActions({
  enquiry,
  members,
  quote,
  quoteSettings,
  quoteTemplates,
  studioName,
}: {
  enquiry: StudioEnquiryRecord;
  members: Pick<StudioMemberRecord, "id" | "name">[];
  /** Latest quotation on this enquiry. */
  quote: EnquiryQuoteSummary | null;
  quoteSettings: StudioQuoteSettings;
  quoteTemplates: StudioQuoteTemplate[];
  studioName: string;
}) {
  const closed = enquiry.status === "booked" || enquiry.status === "lost";
  const open = !closed && !enquiry.projectId;
  const pending = nextFollowUp(enquiry.followUps);

  return (
    <div className="flex items-center justify-end gap-1">
      {enquiry.projectId && (
        <Button asChild variant="outline" size="sm">
          <Link href={`/studio/projects/${enquiry.projectId}` as Route}>
            <FolderOpen />
            Project
          </Link>
        </Button>
      )}

      {open && (
        <QuickQuoteDialog
          enquiry={enquiry}
          studioName={studioName}
          settings={quoteSettings}
          templates={quoteTemplates}
          previous={
            quote
              ? {
                  items: quote.items,
                  discount: quote.discount,
                  taxPercent: quote.taxPercent,
                  revision: quote.revision,
                  total: quote.total,
                }
              : null
          }
          trigger={
            quote ? (
              <Button size="sm" variant="outline">
                <FileText />
                Revise quote
              </Button>
            ) : (
              <Button size="sm">
                <FileText />
                Send quote
              </Button>
            )
          }
        />
      )}

      {open &&
        (pending ? (
          <FollowUpResultDialog
            enquiryId={enquiry.id}
            clientName={enquiry.name}
            followUp={pending}
            trigger={
              <Button size="sm" variant="outline">
                <PhoneCall />
                Log follow-up
              </Button>
            }
          />
        ) : (
          <ScheduleFollowUpDialog
            enquiryId={enquiry.id}
            clientName={enquiry.name}
            trigger={
              <Button size="sm" variant="outline">
                <CalendarPlus />
                Follow-up
              </Button>
            }
          />
        ))}

      {open && (
        <BookEnquiryDialog
          enquiry={enquiry}
          quoteTotal={quote?.total ?? null}
          trigger={
            <Button size="sm" variant="ghost" className="text-emerald-700">
              Book
              <ArrowRight />
            </Button>
          }
        />
      )}

      <EnquirySheet
        enquiry={enquiry}
        members={members}
        trigger={
          <Button variant="ghost" size="icon-sm" aria-label="Edit enquiry">
            <Pencil />
          </Button>
        }
      />
      <ConfirmAction
        trigger={
          <Button
            variant="ghost"
            size="icon-sm"
            aria-label="Delete enquiry"
            className="text-muted-foreground hover:text-destructive"
          >
            <Trash2 />
          </Button>
        }
        title={`Delete enquiry from ${enquiry.name}?`}
        description="The enquiry and its follow-ups are removed for good. Any project already created from it stays."
        success="Enquiry deleted"
        request={() =>
          apiClient.studio.enquiries[":id"].$delete({
            param: { id: enquiry.id },
          })
        }
      />
    </div>
  );
}
