"use client";

import {
  CheckCircle2,
  CloudOff,
  Download,
  Heart,
  Loader2,
  Send,
} from "lucide-react";
import { useRouter } from "next/navigation";
import { useCallback, useEffect, useMemo, useState } from "react";
import { toast } from "sonner";
import { Button } from "@/components/ui/button";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogTitle,
} from "@/components/ui/dialog";
import { Textarea } from "@/components/ui/textarea";
import { cn } from "@/lib/utils";
import type { PublicSheet } from "@/server/services/contact-sheet";
import { PhotoViewer, type ViewerItem } from "./photo-viewer";
import { useHearts } from "./use-hearts";

type OpenSheet = Extract<PublicSheet, { state: "open" }>;

const dateFmt = new Intl.DateTimeFormat("en-IN", {
  day: "numeric",
  month: "short",
  hour: "numeric",
  minute: "2-digit",
});

/**
 * The client's Contact Sheet: a grid with a heart on every photo. Hearts
 * save as they're tapped; Submit asks to confirm, then sends the picks to
 * the photographer. After delivery the Finals tab has the edits.
 */
export function ClientSheet({ sheet }: { sheet: OpenSheet }) {
  const router = useRouter();
  const api = `/api/studio-public/sheets/${sheet.slug}`;
  const readOnly = sheet.status !== "selecting";
  const initial = useMemo(
    () => Object.fromEntries(sheet.photos.map((p) => [p.id, p.loved])),
    [sheet.photos],
  );
  const hearts = useHearts(sheet.slug, initial, { readOnly });

  const [tab, setTab] = useState<"pick" | "finals">(
    sheet.status === "delivered" && sheet.finals.length ? "finals" : "pick",
  );
  const [set, setSet] = useState<string | null>(null);
  const [onlyLoved, setOnlyLoved] = useState(false);
  const [viewer, setViewer] = useState<number | null>(null);
  const [confirm, setConfirm] = useState(false);
  const [message, setMessage] = useState("");
  const [sending, setSending] = useState(false);

  const sets = useMemo(
    () => [...new Set(sheet.photos.map((p) => p.setName))],
    [sheet.photos],
  );
  const shown = useMemo(
    () =>
      sheet.photos.filter(
        (p) =>
          (!set || p.setName === set) && (!onlyLoved || hearts.loved[p.id]),
      ),
    [sheet.photos, set, onlyLoved, hearts.loved],
  );

  const pickItems: ViewerItem[] = useMemo(
    () =>
      shown.map((p) => ({
        id: p.id,
        filename: p.filename,
        src: `${api}/photos/${p.id}/preview`,
        thumbUrl: p.thumbUrl,
      })),
    [shown, api],
  );
  const finalItems: ViewerItem[] = useMemo(
    () =>
      sheet.finals.map((p) => ({
        id: p.id,
        filename: p.filename,
        src: `${api}/photos/${p.id}/final`,
        thumbUrl: p.thumbUrl,
        downloadUrl: `${api}/photos/${p.id}/download`,
      })),
    [sheet.finals, api],
  );

  const toggle = useCallback(
    (id: string) => hearts.toggle(id, sheet.selectionLimit),
    [hearts, sheet.selectionLimit],
  );

  async function submit() {
    setSending(true);
    try {
      // Make sure every heart is on the server before locking.
      await hearts.flush();
      if (hearts.hasPending()) {
        toast.error("Some hearts haven't saved yet. Check your connection.");
        return;
      }
      const response = await fetch(`${api}/submit`, {
        method: "POST",
        headers: { "content-type": "application/json" },
        body: JSON.stringify({ message: message.trim() || null }),
      });
      const body = (await response.json().catch(() => null)) as {
        message?: string;
      } | null;
      if (!response.ok) {
        toast.error(body?.message ?? "Couldn't send. Please try again.");
        return;
      }
      setConfirm(false);
      toast.success(`Sent to ${sheet.studioName}!`);
      router.refresh();
    } catch {
      toast.error("Network error. Please try again.");
    } finally {
      setSending(false);
    }
  }

  const limitText = sheet.selectionLimit ? ` / ${sheet.selectionLimit}` : "";

  return (
    <main className="min-h-svh bg-white pb-28">
      <header className="mx-auto max-w-6xl px-4 pt-8 pb-4 sm:px-6">
        <p className="text-xs font-medium tracking-widest text-slate-500 uppercase">
          {sheet.studioName}
        </p>
        <h1 className="mt-1 text-2xl font-semibold tracking-tight text-slate-950 sm:text-3xl">
          {sheet.title}
        </h1>
        <p className="mt-1 text-sm text-slate-600">
          {readOnly
            ? sheet.status === "delivered"
              ? `Hi ${sheet.clientName}, your edited photos are ready.`
              : `Thanks ${sheet.clientName}! Your selection was sent${
                  sheet.submittedAt
                    ? ` on ${dateFmt.format(new Date(sheet.submittedAt))}`
                    : ""
                }.`
            : `Hi ${sheet.clientName}, tap the ♥ on the photos you love, then press Submit.`}
        </p>
        {sheet.message ? (
          <p className="mt-3 rounded-xl bg-amber-50 px-4 py-3 text-sm text-amber-900">
            {sheet.message}
          </p>
        ) : null}
      </header>

      {sheet.status === "delivered" && sheet.finals.length ? (
        <div className="mx-auto flex max-w-6xl gap-1 border-b border-slate-200 px-4 sm:px-6">
          {(
            [
              ["finals", `Finals (${sheet.finals.length})`],
              ["pick", `My picks (${hearts.count})`],
            ] as const
          ).map(([value, label]) => (
            <button
              key={value}
              type="button"
              onClick={() => setTab(value)}
              className={cn(
                "-mb-px border-b-2 px-3 py-2.5 text-sm",
                tab === value
                  ? "border-slate-900 font-medium text-slate-950"
                  : "border-transparent text-slate-500",
              )}
            >
              {label}
            </button>
          ))}
        </div>
      ) : null}

      {tab === "finals" ? (
        <Finals sheet={sheet} items={finalItems} onOpen={setViewer} api={api} />
      ) : (
        <section className="mx-auto max-w-6xl px-2 sm:px-6">
          <div className="sticky top-0 z-10 -mx-2 flex gap-2 overflow-x-auto bg-white/95 px-2 py-3 backdrop-blur scrollbar-none sm:mx-0 sm:px-0">
            {sets.length > 1 ? (
              <>
                <Chip active={!set} onClick={() => setSet(null)}>
                  All
                </Chip>
                {sets.map((name) => (
                  <Chip
                    key={name}
                    active={set === name}
                    onClick={() => setSet(name)}
                  >
                    {name}
                  </Chip>
                ))}
              </>
            ) : null}
            <Chip active={onlyLoved} onClick={() => setOnlyLoved((v) => !v)}>
              <Heart className="size-3.5 fill-rose-500 text-rose-500" />
              Loved ({hearts.count})
            </Chip>
          </div>

          {shown.length === 0 ? (
            <p className="py-16 text-center text-sm text-slate-500">
              {onlyLoved
                ? "No favourites yet. Tap the ♥ on a photo."
                : "Photos will appear here soon."}
            </p>
          ) : (
            <ul className="grid grid-cols-2 gap-1.5 sm:grid-cols-3 sm:gap-2 lg:grid-cols-4 xl:grid-cols-5">
              {shown.map((photo, i) => {
                const isLoved = Boolean(hearts.loved[photo.id]);
                return (
                  <li key={photo.id} className="relative">
                    <button
                      type="button"
                      onClick={() => setViewer(i)}
                      onContextMenu={(e) => e.preventDefault()}
                      aria-label={`Open ${photo.filename}`}
                      className="block aspect-square w-full overflow-hidden rounded-md bg-slate-100 sm:aspect-[4/5]"
                    >
                      {/* biome-ignore lint/performance/noImgElement: signed GCS URLs */}
                      <img
                        src={photo.thumbUrl}
                        alt={photo.filename}
                        loading="lazy"
                        draggable={false}
                        className="size-full object-cover"
                      />
                    </button>
                    <button
                      type="button"
                      onClick={() => toggle(photo.id)}
                      disabled={readOnly}
                      aria-pressed={isLoved}
                      aria-label={
                        isLoved ? "Remove from favourites" : "Add to favourites"
                      }
                      className={cn(
                        "absolute right-1.5 bottom-1.5 flex size-11 items-center justify-center rounded-full shadow-md transition active:scale-90",
                        isLoved ? "bg-rose-500" : "bg-white/90 hover:bg-white",
                        readOnly && !isLoved && "hidden",
                      )}
                    >
                      <Heart
                        className={cn(
                          "size-5",
                          isLoved ? "fill-white text-white" : "text-slate-700",
                        )}
                      />
                    </button>
                  </li>
                );
              })}
            </ul>
          )}
        </section>
      )}

      {tab === "pick" ? (
        <div className="fixed inset-x-0 bottom-0 z-20 border-t border-slate-200 bg-white/95 backdrop-blur">
          <div className="mx-auto flex max-w-6xl items-center gap-3 px-4 py-3 pb-[max(0.75rem,env(safe-area-inset-bottom))] sm:px-6">
            <div className="min-w-0 flex-1">
              <p className="flex items-center gap-1.5 font-semibold text-slate-950">
                <Heart className="size-4 fill-rose-500 text-rose-500" />
                {hearts.count}
                {limitText} selected
              </p>
              <p
                className="flex items-center gap-1 text-xs text-slate-500"
                aria-live="polite"
              >
                {readOnly ? (
                  "Selection sent"
                ) : hearts.state === "saving" ? (
                  <>
                    <Loader2 className="size-3 animate-spin" /> Saving…
                  </>
                ) : hearts.state === "offline" ? (
                  <>
                    <CloudOff className="size-3" /> Offline: saved on this
                    phone, will sync
                  </>
                ) : (
                  <>
                    <CheckCircle2 className="size-3 text-emerald-600" /> All
                    changes saved
                  </>
                )}
              </p>
            </div>
            {!readOnly ? (
              <Button
                size="lg"
                disabled={hearts.count === 0}
                onClick={() => setConfirm(true)}
                className="rounded-full"
              >
                <Send />
                Submit
              </Button>
            ) : null}
          </div>
        </div>
      ) : null}

      <Dialog open={confirm} onOpenChange={setConfirm}>
        <DialogContent className="max-w-md bg-white sm:max-w-md">
          <div className="space-y-1.5">
            <DialogTitle>
              Send {hearts.count} photo{hearts.count === 1 ? "" : "s"} to{" "}
              {sheet.studioName}?
            </DialogTitle>
            <DialogDescription>
              Your photographer is notified right away. After sending you can't
              change your picks unless they reopen the selection.
            </DialogDescription>
          </div>
          <Textarea
            aria-label="Note for your photographer (optional)"
            placeholder="Note for your photographer (optional)"
            rows={3}
            maxLength={600}
            value={message}
            onChange={(e) => setMessage(e.target.value)}
          />
          <div className="flex flex-col-reverse gap-2 sm:flex-row sm:justify-end">
            <Button variant="outline" onClick={() => setConfirm(false)}>
              Keep choosing
            </Button>
            <Button onClick={() => void submit()} disabled={sending}>
              {sending ? <Loader2 className="animate-spin" /> : <Send />}
              Yes, send to photographer
            </Button>
          </div>
        </DialogContent>
      </Dialog>

      {viewer !== null ? (
        <PhotoViewer
          items={tab === "finals" ? finalItems : pickItems}
          index={viewer}
          onIndex={setViewer}
          onClose={() => setViewer(null)}
          loved={tab === "pick" ? (id) => Boolean(hearts.loved[id]) : undefined}
          onToggleLove={tab === "pick" && !readOnly ? toggle : undefined}
          readOnly={readOnly}
        />
      ) : null}
    </main>
  );
}

function Chip({
  active,
  onClick,
  children,
}: {
  active: boolean;
  onClick: () => void;
  children: React.ReactNode;
}) {
  return (
    <button
      type="button"
      onClick={onClick}
      aria-pressed={active}
      className={cn(
        "inline-flex shrink-0 items-center gap-1.5 rounded-full border px-3 py-1.5 text-sm transition",
        active
          ? "border-slate-900 bg-slate-900 text-white"
          : "border-slate-200 bg-white text-slate-700 hover:border-slate-300",
      )}
    >
      {children}
    </button>
  );
}

type Zip = OpenSheet["finalsZip"];

function Finals({
  sheet,
  items,
  onOpen,
  api,
}: {
  sheet: OpenSheet;
  items: ViewerItem[];
  onOpen: (index: number) => void;
  api: string;
}) {
  const [zip, setZip] = useState<Zip>(sheet.finalsZip);
  const [busy, setBusy] = useState(false);

  useEffect(() => {
    if (zip?.status !== "building") return;
    const timer = setInterval(async () => {
      const response = await fetch(`${api}/finals-zip`);
      if (response.ok) setZip(((await response.json()) as { zip: Zip }).zip);
    }, 4000);
    return () => clearInterval(timer);
  }, [zip?.status, api]);

  async function build() {
    setBusy(true);
    try {
      const response = await fetch(`${api}/finals-zip`, { method: "POST" });
      const body = (await response.json().catch(() => null)) as {
        zip?: Zip;
        message?: string;
      } | null;
      if (!response.ok)
        toast.error(body?.message ?? "Couldn't prepare the download.");
      else setZip(body?.zip ?? null);
    } finally {
      setBusy(false);
    }
  }

  return (
    <section className="mx-auto max-w-6xl space-y-4 px-2 py-4 sm:px-6">
      <div className="flex flex-wrap items-center gap-2 px-2 sm:px-0">
        <p className="flex-1 text-sm text-slate-600">
          {items.length} edited photo{items.length === 1 ? "" : "s"}. Tap one to
          view or download it.
        </p>
        {zip?.status === "ready" ? (
          <Button asChild>
            <a href={`${api}/finals-zip/download`}>
              <Download />
              Download all ({zip.files})
            </a>
          </Button>
        ) : zip?.status === "building" ? (
          <Button disabled>
            <Loader2 className="animate-spin" />
            Preparing {zip.files} photos…
          </Button>
        ) : (
          <Button onClick={() => void build()} disabled={busy}>
            {busy ? <Loader2 className="animate-spin" /> : <Download />}
            Download all
          </Button>
        )}
      </div>
      <ul className="grid grid-cols-2 gap-1.5 sm:grid-cols-3 sm:gap-2 lg:grid-cols-4 xl:grid-cols-5">
        {items.map((item, i) => (
          <li key={item.id}>
            <button
              type="button"
              onClick={() => onOpen(i)}
              aria-label={`Open ${item.filename}`}
              className="block aspect-square w-full overflow-hidden rounded-md bg-slate-100 sm:aspect-[4/5]"
            >
              {item.thumbUrl ? (
                // biome-ignore lint/performance/noImgElement: signed GCS URLs
                <img
                  src={item.thumbUrl}
                  alt={item.filename}
                  loading="lazy"
                  className="size-full object-cover"
                />
              ) : null}
            </button>
          </li>
        ))}
      </ul>
    </section>
  );
}
