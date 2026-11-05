import { ArrowLeft } from "lucide-react";
import type { Metadata } from "next";
import { headers } from "next/headers";
import Link from "next/link";
import {
  QuotationBuilder,
  type QuotationPrefill,
} from "@/components/studio/quotation-builder";
import { StudioPageHeader } from "@/components/studio/studio-ui";
import type { SearchParamsRecord } from "@/lib/search-params";
import { dateToKey } from "@/lib/studio";
import { studioEnquiryDal } from "@/server/db/dal/studio";
import { getStudioPageContext } from "@/server/services/studio";
import { getQuoteSettings } from "@/server/services/studio-ops";

export const metadata: Metadata = { title: "New quotation" };

export default async function NewQuotationPage({
  searchParams,
}: {
  searchParams: Promise<SearchParamsRecord>;
}) {
  const { studio } = await getStudioPageContext(await headers());
  const params = await searchParams;
  const enquiry =
    typeof params.enquiry === "string"
      ? await studioEnquiryDal.get(studio.id, params.enquiry).catch(() => null)
      : null;

  const prefill: QuotationPrefill | undefined = enquiry
    ? {
        enquiryId: enquiry.id,
        clientName: enquiry.name,
        clientPhone: enquiry.contact,
        clientEmail: enquiry.email,
        shootType: enquiry.shootType,
        eventDate: enquiry.eventDate ? dateToKey(enquiry.eventDate) : null,
        venue: enquiry.venue,
      }
    : undefined;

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
        title="New quotation"
        subtitle={
          enquiry
            ? `For ${enquiry.name}'s enquiry`
            : "Saved as a draft. Share it when you're ready."
        }
      />
      <QuotationBuilder settings={getQuoteSettings(studio)} prefill={prefill} />
    </>
  );
}
