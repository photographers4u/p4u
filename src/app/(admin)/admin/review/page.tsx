import {
  CalendarPlus,
  Check,
  Clock,
  Mail,
  MapPin,
  Phone,
  Video,
} from "lucide-react";
import { headers } from "next/headers";
import { StaffNotes } from "@/components/admin/photographers/staff-notes";
import {
  ReviewWorkspace,
  type ReviewWorkspaceSelection,
} from "@/components/admin/review/review-workspace";
import { StaffActivityFeed } from "@/components/admin/staff/staff-activity-feed";
import { PageHeader } from "@/components/admin/ui/page-header";
import { Badge } from "@/components/ui/badge";
import { formatLastActive } from "@/lib/admin-analytics-format";
import { hasAdminPermission } from "@/lib/admin-permissions";
import {
  formatPhotographerExperience,
  getPhotographerStatusViewModel,
  getProfileInitials,
} from "@/lib/photographer-presentation";
import { getAllowedPhotographerReviewStatuses } from "@/lib/photographer-status";
import type { SearchParamsRecord } from "@/lib/search-params";
import { cn } from "@/lib/utils";
import { getAdminAuthSession } from "@/server/auth/session";
import type { AdminPhotographerReviewEntry } from "@/server/db/controller/photographer";
import {
  REVIEW_QUEUE_STATUSES,
  type ReviewQueueStatus,
  reviewQueueDal,
} from "@/server/db/dal/review-queue";
import { type StaffNoteRecord, staffNoteDal } from "@/server/db/dal/staff-note";
import {
  MIN_BIO_LENGTH,
  MIN_PORTFOLIO_PHOTOS,
} from "@/server/services/admin-photographer-overview";
import { getAdminPhotographerEntryById } from "@/server/services/photographer";
import { getPhotographerStaffHistory } from "@/server/services/staff-activity";

const PORTFOLIO_PREVIEW_LIMIT = 12;

type ReviewPageProps = {
  searchParams: Promise<SearchParamsRecord>;
};

function firstParam(value: string | string[] | undefined) {
  return Array.isArray(value) ? value[0] : value;
}

function isQueueStatus(value: string | undefined): value is ReviewQueueStatus {
  return (REVIEW_QUEUE_STATUSES as readonly string[]).includes(value ?? "");
}

export default async function ReviewPage({ searchParams }: ReviewPageProps) {
  const session = await getAdminAuthSession({
    headers: await headers(),
    permission: "photographer.review",
  });

  const params = await searchParams;
  const counts = await reviewQueueDal.countByStatus();
  const requestedStatus = firstParam(params.status);
  // Default to the first list that has work in it.
  const status: ReviewQueueStatus = isQueueStatus(requestedStatus)
    ? requestedStatus
    : (REVIEW_QUEUE_STATUSES.find((entry) => counts[entry] > 0) ?? "submitted");

  const items = await reviewQueueDal.list(status);
  const requestedId = firstParam(params.id);
  const selectedId =
    requestedId && items.some((item) => item.id === requestedId)
      ? requestedId
      : items[0]?.id;

  const [entry, history, notes] = selectedId
    ? await Promise.all([
        getAdminPhotographerEntryById(selectedId),
        getPhotographerStaffHistory(selectedId),
        staffNoteDal.listByPhotographer(selectedId, 10),
      ])
    : [null, [], []];

  const selected: ReviewWorkspaceSelection | null = entry
    ? {
        id: entry.id,
        name: entry.name,
        allowedTransitions: getAllowedPhotographerReviewStatuses(entry),
      }
    : null;

  return (
    <div className="space-y-4">
      <PageHeader
        title="Review queue"
        description="Work through profiles waiting on a decision. Press ? for shortcuts."
      />

      <ReviewWorkspace
        status={status}
        counts={counts}
        items={items}
        selected={selected}
        now={Date.now()}
      >
        {entry ? (
          <ProfilePreview
            entry={entry}
            history={history}
            notes={notes}
            canWriteNotes={hasAdminPermission(
              session.user.role,
              "photographer.edit",
            )}
          />
        ) : null}
      </ReviewWorkspace>
    </div>
  );
}

function ProfilePreview({
  entry,
  history,
  notes,
  canWriteNotes,
}: {
  entry: AdminPhotographerReviewEntry;
  history: Awaited<ReturnType<typeof getPhotographerStaffHistory>>;
  notes: StaffNoteRecord[];
  canWriteNotes: boolean;
}) {
  const status = getPhotographerStatusViewModel(entry);
  const checks = [
    { label: "Profile photo", done: Boolean(entry.avatar) },
    {
      label: `${MIN_PORTFOLIO_PHOTOS}+ portfolio photos (${entry.uploadsCount})`,
      done: entry.uploadsCount >= MIN_PORTFOLIO_PHOTOS,
    },
    {
      label: "Specialities with prices",
      done: entry.specialities.length > 0,
    },
    {
      label: `Bio of ${MIN_BIO_LENGTH}+ characters`,
      done: (entry.bio?.trim().length ?? 0) >= MIN_BIO_LENGTH,
    },
    { label: "City", done: Boolean(entry.locationCity) },
    { label: "Experience", done: Boolean(entry.experienceYears) },
    { label: "Phone number", done: Boolean(entry.contact?.phone) },
    {
      label: "Showreel",
      done: Boolean(entry.instagramReelUrl || entry.youtubeVideoUrl),
    },
  ];
  const doneCount = checks.filter((check) => check.done).length;

  return (
    <article className="divide-y divide-slate-100">
      <header className="flex flex-wrap items-start gap-4 p-5">
        <span className="flex size-16 shrink-0 items-center justify-center overflow-hidden rounded-full bg-slate-100 text-lg font-semibold text-slate-600">
          {entry.avatar ? (
            // biome-ignore lint/performance/noImgElement: uploaded assets are stored on an external host
            <img src={entry.avatar} alt="" className="size-full object-cover" />
          ) : (
            getProfileInitials(entry.name)
          )}
        </span>
        <div className="min-w-0 flex-1">
          <div className="flex flex-wrap items-center gap-2">
            <h2 className="text-lg font-semibold text-slate-950">
              {entry.name ?? "Untitled profile"}
            </h2>
            <Badge variant={status.badgeVariant}>{status.label}</Badge>
          </div>
          <p className="mt-1 flex flex-wrap items-center gap-x-3 gap-y-1 text-sm text-slate-500">
            <span className="inline-flex items-center gap-1">
              <MapPin className="size-3.5" />
              {entry.locationCity ?? "No city"}
            </span>
            {entry.experienceYears ? (
              <span>{formatPhotographerExperience(entry.experienceYears)}</span>
            ) : null}
            <span className="inline-flex items-center gap-1">
              <CalendarPlus className="size-3.5" />
              Joined {formatLastActive(entry.createdAt).toLowerCase()}
            </span>
            <span className="inline-flex items-center gap-1">
              <Clock className="size-3.5" />
              Last change {formatLastActive(entry.updatedAt).toLowerCase()}
            </span>
          </p>
        </div>
      </header>

      {entry.contact ? (
        <section className="flex flex-wrap gap-2 p-5">
          <a
            href={`tel:${entry.contact.phone}`}
            className="inline-flex items-center gap-2 rounded-lg border border-slate-200 px-3 py-2 text-sm font-medium text-slate-900 hover:bg-slate-50"
          >
            <Phone className="size-4 text-slate-500" />
            {entry.contact.phone}
          </a>
          <a
            href={`mailto:${entry.contact.email}`}
            className="inline-flex min-w-0 items-center gap-2 rounded-lg border border-slate-200 px-3 py-2 text-sm text-slate-700 hover:bg-slate-50"
          >
            <Mail className="size-4 shrink-0 text-slate-500" />
            <span className="truncate">{entry.contact.email}</span>
          </a>
        </section>
      ) : null}

      {entry.status === "on_hold" && entry.rejectionReason ? (
        <section className="p-5">
          <p className="text-xs font-medium tracking-wide text-slate-500 uppercase">
            Current hold reason
          </p>
          <p className="mt-1.5 rounded-lg bg-amber-50 p-3 text-sm whitespace-pre-line text-amber-900">
            {entry.rejectionReason}
          </p>
        </section>
      ) : null}

      <section className="p-5">
        <div className="flex items-center justify-between">
          <p className="text-xs font-medium tracking-wide text-slate-500 uppercase">
            Profile checklist
          </p>
          <span className="text-xs text-slate-500 tabular-nums">
            {doneCount} of {checks.length}
          </span>
        </div>
        <ul className="mt-3 grid gap-2 sm:grid-cols-2">
          {checks.map((check) => (
            <li
              key={check.label}
              className={cn(
                "flex items-center gap-2 text-sm",
                check.done ? "text-slate-700" : "text-slate-400",
              )}
            >
              <span
                className={cn(
                  "flex size-4 shrink-0 items-center justify-center rounded-full",
                  check.done
                    ? "bg-emerald-500 text-white"
                    : "border border-slate-300",
                )}
              >
                {check.done ? <Check className="size-3" /> : null}
              </span>
              {check.label}
            </li>
          ))}
        </ul>
      </section>

      <section className="p-5">
        <p className="text-xs font-medium tracking-wide text-slate-500 uppercase">
          Portfolio
        </p>
        {entry.uploads.length === 0 ? (
          <p className="mt-2 text-sm text-slate-500">No photos uploaded</p>
        ) : (
          <div className="mt-3 grid grid-cols-3 gap-2 sm:grid-cols-4 xl:grid-cols-6">
            {entry.uploads.slice(0, PORTFOLIO_PREVIEW_LIMIT).map((upload) => (
              <a
                key={upload.id}
                href={upload.imageUrl}
                target="_blank"
                rel="noreferrer"
                className="aspect-square overflow-hidden rounded-md bg-slate-100"
              >
                {/* biome-ignore lint/performance/noImgElement: uploaded assets are stored on an external host */}
                <img
                  src={upload.imageUrl}
                  alt=""
                  loading="lazy"
                  className="size-full object-cover transition hover:scale-105"
                />
              </a>
            ))}
          </div>
        )}
        {entry.uploadsCount > PORTFOLIO_PREVIEW_LIMIT ? (
          <p className="mt-2 text-xs text-slate-500">
            +{entry.uploadsCount - PORTFOLIO_PREVIEW_LIMIT} more on the full
            profile
          </p>
        ) : null}
        {entry.instagramReelUrl || entry.youtubeVideoUrl ? (
          <div className="mt-3 flex flex-wrap gap-2">
            {entry.instagramReelUrl ? (
              <a
                href={entry.instagramReelUrl}
                target="_blank"
                rel="noreferrer"
                className="inline-flex items-center gap-1.5 text-sm font-medium text-slate-700 hover:text-slate-950"
              >
                <Video className="size-4" />
                Instagram reel
              </a>
            ) : null}
            {entry.youtubeVideoUrl ? (
              <a
                href={entry.youtubeVideoUrl}
                target="_blank"
                rel="noreferrer"
                className="inline-flex items-center gap-1.5 text-sm font-medium text-slate-700 hover:text-slate-950"
              >
                <Video className="size-4" />
                YouTube video
              </a>
            ) : null}
          </div>
        ) : null}
      </section>

      <section className="grid gap-5 p-5 lg:grid-cols-2">
        <div>
          <p className="text-xs font-medium tracking-wide text-slate-500 uppercase">
            Bio
          </p>
          <p className="mt-2 text-sm leading-relaxed whitespace-pre-line text-slate-700">
            {entry.bio?.trim() || "No bio yet"}
          </p>
        </div>
        <div>
          <p className="text-xs font-medium tracking-wide text-slate-500 uppercase">
            Specialities
          </p>
          {entry.specialities.length === 0 ? (
            <p className="mt-2 text-sm text-slate-500">None added</p>
          ) : (
            <ul className="mt-2 space-y-1.5 text-sm">
              {entry.specialities.map((speciality) => (
                <li
                  key={speciality.id}
                  className="flex justify-between gap-3 text-slate-700"
                >
                  <span>{speciality.name}</span>
                  <span className="text-slate-500 tabular-nums">
                    from ₹{speciality.startingPrice.toLocaleString("en-IN")}
                  </span>
                </li>
              ))}
            </ul>
          )}
        </div>
      </section>

      <section className="p-5">
        <p className="mb-3 text-xs font-medium tracking-wide text-slate-500 uppercase">
          Internal notes
        </p>
        <StaffNotes
          photographerId={entry.id}
          notes={notes}
          canWrite={canWriteNotes}
          compact
        />
      </section>

      <section className="p-5">
        <p className="mb-3 text-xs font-medium tracking-wide text-slate-500 uppercase">
          Staff history
        </p>
        <StaffActivityFeed
          entries={history.slice(0, 8)}
          hide="photographer"
          emptyText="No staff actions yet"
        />
      </section>
    </article>
  );
}
