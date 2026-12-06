import { Heart, Images } from "lucide-react";
import type { Metadata, Route } from "next";
import { headers } from "next/headers";
import Link from "next/link";
import { NewSheetButton } from "@/components/contact-sheets/new-sheet-button";
import { ProGate } from "@/components/studio/pro-gate";
import {
  EmptyState,
  Pill,
  StudioCard,
  StudioPageHeader,
} from "@/components/studio/studio-ui";
import {
  formatBytes,
  type SheetStatus,
  sheetStatusLabels,
} from "@/lib/contact-sheet";
import { formatPhoneNumber } from "@/lib/phone";
import { collections } from "@/server/db";
import { listSheets } from "@/server/services/contact-sheet";
import { getStudioPageContext } from "@/server/services/studio";

export const metadata: Metadata = { title: "Contact Sheets" };

const STATUS_TONE: Record<SheetStatus, string> = {
  selecting: "bg-sky-50 text-sky-700 ring-sky-200",
  submitted: "bg-rose-50 text-rose-700 ring-rose-200",
  delivered: "bg-emerald-50 text-emerald-700 ring-emerald-200",
  closed: "bg-slate-50 text-slate-600 ring-slate-200",
};

const dateFmt = new Intl.DateTimeFormat("en-IN", {
  day: "numeric",
  month: "short",
  timeZone: "Asia/Kolkata",
});

export default async function ContactSheetsPage() {
  const { user, studio } = await getStudioPageContext(
    await headers(),
    "production.manage",
  );
  const { sheets, entitlements, usage } = await listSheets(user.id);
  const projects = await collections.studioProject
    .find({ studioId: studio.id }, { projection: { name: 1, clientName: 1 } })
    .sort({ createdAt: -1 })
    .limit(200)
    .toArray();

  const atLimit =
    entitlements.maxActiveSheets > 0 &&
    usage.activeSheets >= entitlements.maxActiveSheets;

  const list = (
    <>
      {entitlements.contactSheet ? (
        <p className="text-xs text-muted-foreground">
          {usage.activeSheets}
          {entitlements.maxActiveSheets > 0
            ? ` of ${entitlements.maxActiveSheets}`
            : ""}{" "}
          open · {formatBytes(usage.storageBytes)}
          {entitlements.storageGb > 0 ? ` of ${entitlements.storageGb} GB` : ""}{" "}
          used
        </p>
      ) : (
        <div className="rounded-xl border border-amber-200 bg-amber-50 p-4 text-sm text-amber-800">
          Your Pro plan has ended. Clients can still open their links, but you
          can't add photos or new sheets.{" "}
          <Link href="/studio/billing" className="font-medium underline">
            Renew Pro
          </Link>
        </div>
      )}
      {sheets.length === 0 ? (
        <StudioCard>
          <EmptyState
            icon={Images}
            title="No Contact Sheets yet"
            description="Upload a shoot, send the link on WhatsApp, and your client hearts the photos they want."
          />
        </StudioCard>
      ) : (
        <ul className="grid gap-3 md:grid-cols-2 xl:grid-cols-3">
          {sheets.map((sheet) => (
            <li key={sheet.id}>
              <Link
                href={`/studio/contact-sheets/${sheet.id}` as Route}
                className="block rounded-2xl border border-slate-200 bg-white p-4 transition hover:border-primary/40 hover:shadow-sm"
              >
                <div className="flex items-start gap-2">
                  <div className="min-w-0 flex-1">
                    <p className="truncate font-semibold text-slate-950">
                      {sheet.title}
                    </p>
                    <p className="truncate text-sm text-muted-foreground">
                      {sheet.clientName} ·{" "}
                      {formatPhoneNumber(sheet.clientPhone)}
                    </p>
                  </div>
                  <Pill className={STATUS_TONE[sheet.status]}>
                    {sheetStatusLabels[sheet.status]}
                  </Pill>
                </div>
                <div className="mt-3 flex items-center gap-4 text-sm text-slate-600">
                  <span>{sheet.photos} photos</span>
                  <span className="inline-flex items-center gap-1">
                    <Heart className="size-3.5 fill-rose-500 text-rose-500" />
                    {sheet.loved}
                    {sheet.selectionLimit ? ` / ${sheet.selectionLimit}` : ""}
                  </span>
                  {sheet.edits ? <span>{sheet.edits} edits</span> : null}
                  <span className="ml-auto text-xs text-muted-foreground">
                    {dateFmt.format(sheet.updatedAt)}
                  </span>
                </div>
              </Link>
            </li>
          ))}
        </ul>
      )}
    </>
  );

  return (
    <>
      <StudioPageHeader
        title="Contact Sheets"
        subtitle="Clients heart their favourites on one private link; you download the originals and deliver edits back to the same link."
        actions={
          entitlements.contactSheet ? (
            <NewSheetButton
              disabled={atLimit}
              projects={projects.map((p) => ({
                id: p._id,
                name: p.name,
                clientName: p.clientName,
              }))}
            />
          ) : null
        }
      />
      {sheets.length > 0 ? (
        list
      ) : (
        <ProGate
          studioId={studio.id}
          feature="contactSheet"
          title="Contact Sheet is a Pro feature"
          description="Upload RAW or JPEG shoots, let clients pick on their phone, and download every selected original in one zip."
        >
          {list}
        </ProGate>
      )}
    </>
  );
}
