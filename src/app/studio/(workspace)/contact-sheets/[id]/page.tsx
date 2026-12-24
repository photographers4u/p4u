import { ArrowLeft, Heart } from "lucide-react";
import type { Metadata, Route } from "next";
import { headers } from "next/headers";
import Link from "next/link";
import {
  CopyFilenamesButton,
  ShareSheet,
  SheetSettingsButton,
  SheetStatusActions,
  ZipButton,
} from "@/components/contact-sheets/sheet-actions";
import { SheetUploader } from "@/components/contact-sheets/sheet-uploader";
import { StudioPhotoGrid } from "@/components/contact-sheets/studio-photo-grid";
import { LinkTabs, Pill, StudioCard } from "@/components/studio/studio-ui";
import { sheetStatusLabels } from "@/lib/contact-sheet";
import { formatPhoneNumber } from "@/lib/phone";
import type { SearchParamsRecord } from "@/lib/search-params";
import { getSheetForStudio } from "@/server/services/contact-sheet";
import { getStudioPageContext } from "@/server/services/studio";

export const metadata: Metadata = { title: "Contact Sheet" };

const dateFmt = new Intl.DateTimeFormat("en-IN", {
  day: "numeric",
  month: "short",
  hour: "numeric",
  minute: "2-digit",
  timeZone: "Asia/Kolkata",
});

export default async function ContactSheetPage({
  params,
  searchParams,
}: {
  params: Promise<{ id: string }>;
  searchParams: Promise<SearchParamsRecord>;
}) {
  const { user } = await getStudioPageContext(
    await headers(),
    "production.manage",
  );
  const { id } = await params;
  const query = await searchParams;
  const {
    sheet,
    photos,
    entitlements,
    studio,
    selectedFilenames,
    projectName,
  } = await getSheetForStudio(user.id, id);

  const originals = photos.filter((p) => p.kind === "original");
  const loved = originals.filter((p) => p.loved).length;
  const edits = photos.filter((p) => p.edit).length;
  const tab =
    query.tab === "selected" || query.tab === "finals" ? query.tab : "all";
  const sets = [...new Set(originals.map((p) => p.setName))];
  const base = `/studio/contact-sheets/${sheet.id}`;
  const canUpload = entitlements.contactSheet && sheet.status !== "closed";

  return (
    <>
      <div className="space-y-3">
        <Link
          href="/studio/contact-sheets"
          className="inline-flex items-center gap-1 text-sm text-muted-foreground hover:text-slate-900"
        >
          <ArrowLeft className="size-4" />
          Contact Sheets
        </Link>
        <div className="flex flex-wrap items-start gap-3">
          <div className="min-w-0 flex-1">
            <h1 className="text-2xl font-semibold tracking-tight text-slate-950">
              {sheet.title}
            </h1>
            <p className="text-sm text-muted-foreground">
              {sheet.clientName} · {formatPhoneNumber(sheet.clientPhone)}
              {projectName ? ` · ${projectName}` : ""}
              {sheet.round > 1 ? ` · Round ${sheet.round}` : ""}
            </p>
          </div>
          <Pill>{sheetStatusLabels[sheet.status]}</Pill>
          <SheetSettingsButton
            sheetId={sheet.id}
            initial={{
              title: sheet.title,
              clientName: sheet.clientName,
              clientEmail: sheet.clientEmail,
              watermark: sheet.watermark,
              selectionLimit: sheet.selectionLimit,
              pin: sheet.pin,
              message: sheet.message,
            }}
          />
        </div>
      </div>

      <StudioCard className="space-y-3 p-5">
        <ShareSheet
          url={sheet.url}
          pin={sheet.pin}
          clientName={sheet.clientName}
          clientPhone={sheet.clientPhone}
          studioName={studio.name}
        />
        <p className="text-xs text-muted-foreground">
          {sheet.lastViewedAt
            ? `Client last opened ${dateFmt.format(sheet.lastViewedAt)}.`
            : "The client hasn't opened the link yet."}
          {sheet.submittedAt
            ? ` Selection received ${dateFmt.format(sheet.submittedAt)}.`
            : ""}
        </p>
        {sheet.submitMessage ? (
          <p className="rounded-lg bg-rose-50 px-3 py-2 text-sm text-rose-800">
            {sheet.clientName}: “{sheet.submitMessage}”
          </p>
        ) : null}
        <SheetStatusActions
          sheetId={sheet.id}
          status={sheet.status}
          hasEdits={edits > 0}
        />
      </StudioCard>

      <LinkTabs
        tabs={[
          {
            label: "All photos",
            href: base as Route,
            active: tab === "all",
            count: originals.length,
          },
          {
            label: "Selected",
            href: `${base}?tab=selected` as Route,
            active: tab === "selected",
            count: loved,
          },
          {
            label: "Finals",
            href: `${base}?tab=finals` as Route,
            active: tab === "finals",
            count: edits,
          },
        ]}
      />

      {tab === "all" ? (
        <SheetUploader
          sheetId={sheet.id}
          kind="original"
          sets={sets}
          disabled={!canUpload}
          disabledReason={
            entitlements.contactSheet
              ? "Reopen this sheet to add photos."
              : "Renew Pro to add photos."
          }
        />
      ) : null}

      {tab === "selected" ? (
        <StudioCard className="flex flex-wrap items-center gap-3 p-4">
          <p className="flex flex-1 items-center gap-1.5 text-sm">
            <Heart className="size-4 fill-rose-500 text-rose-500" />
            <span className="font-medium">{loved}</span> picked
            {sheet.selectionLimit ? ` of ${sheet.selectionLimit}` : ""}
            {sheet.status === "selecting" ? " · client is still choosing" : ""}
          </p>
          <CopyFilenamesButton filenames={selectedFilenames} />
          <ZipButton
            sheetId={sheet.id}
            which="selected"
            zip={sheet.zips.selected}
            label="Download selected originals"
          />
        </StudioCard>
      ) : null}

      {tab === "finals" ? (
        <div className="space-y-3">
          <SheetUploader
            sheetId={sheet.id}
            kind="edit"
            disabled={!canUpload}
            disabledReason={
              entitlements.contactSheet
                ? "Reopen this sheet to add edits."
                : "Renew Pro to add edits."
            }
          />
          {edits > 0 ? (
            <StudioCard className="flex flex-wrap items-center gap-3 p-4">
              <p className="flex-1 text-sm">
                {sheet.status === "delivered"
                  ? "Finals are live on the client's link."
                  : "Press Deliver finals when every edit is in."}
              </p>
              <ZipButton
                sheetId={sheet.id}
                which="finals"
                zip={sheet.zips.finals}
                label="Zip all edits"
              />
            </StudioCard>
          ) : null}
        </div>
      ) : null}

      <StudioPhotoGrid sheetId={sheet.id} photos={photos} mode={tab} />
    </>
  );
}
