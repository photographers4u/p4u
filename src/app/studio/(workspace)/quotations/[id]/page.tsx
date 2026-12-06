import { ArrowLeft, Download, MessageSquareQuote } from "lucide-react";
import type { Metadata } from "next";
import { headers } from "next/headers";
import Link from "next/link";
import { notFound } from "next/navigation";
import { QuotationActions } from "@/components/studio/quotation-actions";
import { QuotationBuilder } from "@/components/studio/quotation-builder";
import { ShareLink } from "@/components/studio/share-link";
import {
  Pill,
  StudioCard,
  StudioPageHeader,
} from "@/components/studio/studio-ui";
import { Button } from "@/components/ui/button";
import {
  formatQuoteNumber,
  quotationStatusLabels,
  quotationStatusStyles,
} from "@/lib/studio";
import { getStudioPageContext } from "@/server/services/studio";
import { getQuotation, getQuoteSettings } from "@/server/services/studio-ops";

export const metadata: Metadata = { title: "Quotation" };

export default async function QuotationPage({
  params,
}: {
  params: Promise<{ id: string }>;
}) {
  const { user, studio } = await getStudioPageContext(await headers());
  const { id } = await params;
  const quotation = await getQuotation(user.id, id).catch(() => null);

  if (!quotation) notFound();

  return (
    <>
      <Link
        href="/studio/quotations"
        className="flex w-fit items-center gap-1.5 text-sm text-muted-foreground hover:text-foreground"
      >
        <ArrowLeft className="size-4" />
        Quotations
      </Link>
      <StudioPageHeader
        eyebrow={formatQuoteNumber(quotation.number)}
        title={quotation.title}
        subtitle={
          <span className="flex items-center gap-2">
            <Pill className={quotationStatusStyles[quotation.status]}>
              {quotationStatusLabels[quotation.status]}
            </Pill>
            For {quotation.clientName}
          </span>
        }
        actions={
          quotation.status === "draft" ? null : (
            <Button asChild variant="outline" size="sm">
              <a
                href={`/api/studio-public/quotes/${quotation.token}/pdf?download=1`}
              >
                <Download />
                Download PDF
              </a>
            </Button>
          )
        }
      />

      <div className="grid gap-4 md:grid-cols-2 xl:grid-cols-3">
        <StudioCard className="space-y-3 p-5">
          <h2 className="font-semibold">Share with client</h2>
          {quotation.status === "draft" ? (
            <p className="text-sm text-muted-foreground">
              Mark it as sent to get a link your client can open, accept or
              comment on.
            </p>
          ) : (
            <ShareLink
              path={`/q/${quotation.token}`}
              phone={quotation.clientPhone}
              message={`Hi ${quotation.clientName}, here's your quotation from ${studio.name}:`}
            />
          )}
        </StudioCard>
        <StudioCard className="p-5">
          <QuotationActions
            id={quotation.id}
            status={quotation.status}
            projectId={quotation.projectId}
          />
        </StudioCard>
        {quotation.clientMessage && (
          <StudioCard className="border-amber-200 bg-amber-50/60 p-5">
            <p className="flex items-center gap-2 text-sm font-semibold text-amber-800">
              <MessageSquareQuote className="size-4" />
              Client says
            </p>
            <p className="mt-2 whitespace-pre-line text-sm text-amber-900">
              {quotation.clientMessage}
            </p>
          </StudioCard>
        )}
      </div>

      <QuotationBuilder
        quotation={quotation}
        settings={getQuoteSettings(studio)}
      />
    </>
  );
}
