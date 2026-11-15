"use client";

import {
  Check,
  Copy,
  ExternalLink,
  ImagePlus,
  Link2,
  Loader2,
  Trash2,
} from "lucide-react";
import type * as React from "react";
import { useEffect, useRef, useState } from "react";
import { toast } from "sonner";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Textarea } from "@/components/ui/textarea";
import { apiClient } from "@/lib/api-client";
import { readApiResponse } from "@/lib/api-response";
import { maxImageUploadSizeBytes } from "@/lib/imagekit";
import { formatPhoneNumber, normalizePhoneNumber } from "@/lib/phone";
import {
  landingFieldLabels,
  resolveLandingContacts,
  slugifyLanding,
  TRACKED_LINK_PRESETS,
} from "@/lib/studio";
import { cn } from "@/lib/utils";
import type { StudioLandingPage } from "@/server/db/schema";
import {
  type LandingField,
  landingFieldValues,
  parseInstagramHandle,
} from "@/zod/schema/studio";
import { LandingContactLinks } from "./landing-contact-links";
import { FormField, useStudioAction } from "./studio-form";
import { StudioCard } from "./studio-ui";

function Section({
  title,
  description,
  children,
}: {
  title: string;
  description?: string;
  children: React.ReactNode;
}) {
  return (
    <StudioCard className="space-y-4 p-5">
      <div>
        <h2 className="text-xs font-semibold uppercase tracking-wider text-slate-500">
          {title}
        </h2>
        {description && (
          <p className="mt-1 text-sm text-muted-foreground">{description}</p>
        )}
      </div>
      {children}
    </StudioCard>
  );
}

function CopyRow({ url, label }: { url: string; label?: string }) {
  const [copied, setCopied] = useState(false);

  return (
    <div className="flex items-center gap-2">
      <div className="min-w-0 flex-1 rounded-sm border border-slate-200 bg-slate-50 px-3 py-2">
        {label && (
          <p className="text-[11px] font-medium text-slate-700">{label}</p>
        )}
        <p className="truncate text-xs text-muted-foreground">{url}</p>
      </div>
      <Button
        type="button"
        variant="outline"
        size="sm"
        onClick={async () => {
          await navigator.clipboard.writeText(url);
          setCopied(true);
          setTimeout(() => setCopied(false), 1500);
        }}
      >
        {copied ? <Check /> : <Copy />}
        {copied ? "Copied" : "Copy"}
      </Button>
    </div>
  );
}

/** The editable copy: contacts resolved, numbers shown the way people type them. */
function toEditable(page: StudioLandingPage, studioPhone: string | null) {
  const contacts = resolveLandingContacts(page, studioPhone);
  return {
    ...page,
    instagram: contacts.instagram ? `@${contacts.instagram}` : null,
    whatsapp: contacts.whatsapp ? formatPhoneNumber(contacts.whatsapp) : null,
    phone: contacts.phone ? formatPhoneNumber(contacts.phone) : null,
  };
}

export function LandingPageEditor({
  page: savedPage,
  studioName,
  studioPhone,
}: {
  page: StudioLandingPage;
  studioName: string;
  studioPhone: string | null;
}) {
  const { run, isPending } = useStudioAction();
  const saved = toEditable(savedPage, studioPhone);
  const [page, setPage] = useState(saved);
  const [origin, setOrigin] = useState("");
  const [uploading, setUploading] = useState(false);
  const [campaign, setCampaign] = useState("");
  const fileRef = useRef<HTMLInputElement>(null);

  useEffect(() => setOrigin(window.location.origin), []);

  const baseUrl = `${origin}/book/${saved.slug}`;
  const dirty = JSON.stringify(page) !== JSON.stringify(saved);
  const set = <K extends keyof StudioLandingPage>(
    key: K,
    value: StudioLandingPage[K],
  ) => setPage((current) => ({ ...current, [key]: value }));

  function toggleField(field: LandingField) {
    set(
      "fields",
      page.fields.includes(field)
        ? page.fields.filter((f) => f !== field)
        : landingFieldValues.filter(
            (f) => f === field || page.fields.includes(f),
          ),
    );
  }

  async function uploadCover(file: File) {
    if (file.size > maxImageUploadSizeBytes) {
      toast.error("Please choose an image under 8 MB.");
      return;
    }
    setUploading(true);
    try {
      const body = new FormData();
      body.set("file", file);
      body.set("uploadKind", "studioCover");
      const response = await fetch("/api/uploads/images", {
        method: "POST",
        body,
        credentials: "include",
      });
      const { errorMessage, payload } = await readApiResponse<{
        url?: string;
      }>(response);
      if (!response.ok || !payload?.url) {
        toast.error(errorMessage ?? "Upload failed.");
        return;
      }
      set("coverUrl", payload.url);
    } catch {
      toast.error("Upload failed. Check your connection.");
    } finally {
      setUploading(false);
    }
  }

  const customTag = slugifyLanding(campaign);

  return (
    <div className="grid gap-8 lg:grid-cols-[minmax(0,1fr)_360px]">
      <div className="space-y-5">
        <Section
          title="Your public enquiry link"
          description="Put it in your Instagram bio, WhatsApp status, website button or ads. The same headline, cover, fields and thank-you message power the Enquire popup on your Photographers4U profile. Every enquiry lands in your Enquiries list."
        >
          <div className="flex flex-wrap items-center gap-2">
            <div className="min-w-0 flex-1 truncate rounded-sm border border-slate-200 bg-slate-50 px-3 py-2 text-sm text-muted-foreground">
              {baseUrl}
            </div>
            <Button
              type="button"
              variant="outline"
              onClick={async () => {
                await navigator.clipboard.writeText(baseUrl);
                toast.success("Link copied");
              }}
            >
              <Copy />
              Copy
            </Button>
            <Button asChild variant="outline">
              <a href={`/book/${saved.slug}`} target="_blank" rel="noreferrer">
                <ExternalLink />
                Preview
              </a>
            </Button>
          </div>
          {!saved.enabled && (
            <p className="rounded-sm bg-amber-50 px-3 py-2 text-xs text-amber-800">
              Your page is switched off. Visitors see a “not found” page.
            </p>
          )}
        </Section>

        <Section
          title="Tracked links"
          description="Use a different link in each place so Analytics shows exactly where every lead came from."
        >
          <div className="space-y-2">
            {TRACKED_LINK_PRESETS.map((preset) => (
              <CopyRow
                key={preset.src}
                label={`${preset.label} · ${preset.hint}`}
                url={`${baseUrl}?src=${preset.src}`}
              />
            ))}
          </div>
          <div className="rounded-sm border border-dashed border-slate-300 p-3">
            <p className="mb-2 flex items-center gap-1.5 text-xs font-medium text-slate-700">
              <Link2 className="size-3.5" />
              Custom campaign link
            </p>
            <Input
              value={campaign}
              onChange={(e) => setCampaign(e.target.value)}
              placeholder="e.g. Diwali offer reel, Wedding expo stall"
              maxLength={60}
            />
            {customTag && (
              <div className="mt-2">
                <CopyRow url={`${baseUrl}?c=${customTag}`} />
              </div>
            )}
          </div>
        </Section>

        <Section
          title="Cover photo"
          description="Wide 16:9 photo, around 1920×1080. Max 8 MB."
        >
          <input
            ref={fileRef}
            type="file"
            accept="image/png,image/jpeg,image/webp,image/gif"
            className="hidden"
            onChange={(e) => {
              const file = e.target.files?.[0];
              if (file) void uploadCover(file);
              e.target.value = "";
            }}
          />
          {page.coverUrl ? (
            <div className="relative overflow-hidden rounded-sm border border-slate-200">
              {/* biome-ignore lint/performance/noImgElement: uploaded remote cover */}
              <img
                src={page.coverUrl}
                alt=""
                className="aspect-[16/9] w-full object-cover"
              />
              <div className="absolute right-2 bottom-2 flex gap-2">
                <Button
                  type="button"
                  size="sm"
                  variant="secondary"
                  onClick={() => fileRef.current?.click()}
                  disabled={uploading}
                >
                  Change
                </Button>
                <Button
                  type="button"
                  size="icon-sm"
                  variant="secondary"
                  aria-label="Remove cover"
                  onClick={() => set("coverUrl", null)}
                >
                  <Trash2 />
                </Button>
              </div>
            </div>
          ) : (
            <button
              type="button"
              onClick={() => fileRef.current?.click()}
              disabled={uploading}
              className="flex aspect-[16/9] w-full flex-col items-center justify-center gap-2 rounded-sm border-2 border-dashed border-slate-300 bg-slate-50 text-sm text-muted-foreground transition-colors hover:border-primary hover:text-primary"
            >
              {uploading ? (
                <Loader2 className="size-5 animate-spin" />
              ) : (
                <ImagePlus className="size-5" />
              )}
              {uploading ? "Uploading…" : "Click to upload a cover photo"}
            </button>
          )}
        </Section>

        <Section title="Page text">
          <FormField label="Headline" required>
            {(id) => (
              <Input
                id={id}
                value={page.headline}
                onChange={(e) => set("headline", e.target.value)}
                maxLength={80}
              />
            )}
          </FormField>
          <FormField label="Intro">
            {(id) => (
              <Textarea
                id={id}
                value={page.subtext ?? ""}
                onChange={(e) => set("subtext", e.target.value || null)}
                rows={2}
                maxLength={240}
              />
            )}
          </FormField>
          <div className="grid gap-4 sm:grid-cols-2">
            <FormField label="Button label" required>
              {(id) => (
                <Input
                  id={id}
                  value={page.buttonLabel}
                  onChange={(e) => set("buttonLabel", e.target.value)}
                  maxLength={40}
                />
              )}
            </FormField>
            <FormField label="Thank-you message">
              {(id) => (
                <Input
                  id={id}
                  value={page.thankYou ?? ""}
                  onChange={(e) => set("thankYou", e.target.value || null)}
                  maxLength={240}
                />
              )}
            </FormField>
          </div>
        </Section>

        <Section
          title="Contact links"
          description="Shown below the form so clients can reach you directly. Leave a field empty to hide it."
        >
          <FormField label="Instagram username">
            {(id) => (
              <Input
                id={id}
                value={page.instagram ?? ""}
                onChange={(e) => set("instagram", e.target.value || null)}
                placeholder="@yourstudio"
                maxLength={120}
                autoComplete="off"
              />
            )}
          </FormField>
          <div className="grid gap-4 sm:grid-cols-2">
            <FormField label="WhatsApp number">
              {(id) => (
                <Input
                  id={id}
                  type="tel"
                  inputMode="tel"
                  value={page.whatsapp ?? ""}
                  onChange={(e) => set("whatsapp", e.target.value || null)}
                  placeholder="+91 98765 43210"
                  maxLength={20}
                />
              )}
            </FormField>
            <FormField label="Phone number for calls">
              {(id) => (
                <Input
                  id={id}
                  type="tel"
                  inputMode="tel"
                  value={page.phone ?? ""}
                  onChange={(e) => set("phone", e.target.value || null)}
                  placeholder="+91 98765 43210"
                  maxLength={20}
                />
              )}
            </FormField>
          </div>
        </Section>

        <Section
          title="Form fields"
          description="Name and phone are always asked. Pick what else you need. Fewer fields means more enquiries."
        >
          <div className="flex flex-wrap gap-2">
            {landingFieldValues.map((field) => {
              const on = page.fields.includes(field);
              return (
                <button
                  key={field}
                  type="button"
                  onClick={() => toggleField(field)}
                  className={cn(
                    "flex items-center gap-1.5 rounded-full border px-3 py-1.5 text-sm transition-colors",
                    on
                      ? "border-primary bg-primary/10 text-primary"
                      : "border-slate-200 text-slate-600 hover:border-slate-300",
                  )}
                >
                  {on && <Check className="size-3.5" />}
                  {landingFieldLabels[field]}
                </button>
              );
            })}
          </div>
        </Section>

        <Section title="Page address">
          <FormField
            label="Link"
            hint="Changing this breaks links you've already shared."
          >
            {(id) => (
              <div className="flex items-center">
                <span className="rounded-l-sm border border-r-0 border-slate-200 bg-slate-50 px-3 py-1.5 text-sm text-muted-foreground">
                  /book/
                </span>
                <Input
                  id={id}
                  value={page.slug}
                  onChange={(e) =>
                    set(
                      "slug",
                      e.target.value.toLowerCase().replace(/[^a-z0-9-]/g, ""),
                    )
                  }
                  maxLength={40}
                  className="rounded-l-none"
                />
              </div>
            )}
          </FormField>
          <label className="flex cursor-pointer items-center justify-between gap-4 rounded-sm border border-slate-200 px-3 py-2.5">
            <span>
              <span className="block text-sm font-medium">Page is live</span>
              <span className="block text-xs text-muted-foreground">
                Turn off to stop new enquiries from this page.
              </span>
            </span>
            <input
              type="checkbox"
              checked={page.enabled}
              onChange={(e) => set("enabled", e.target.checked)}
              className="size-4 accent-[var(--primary)]"
            />
          </label>
        </Section>

        <div className="sticky bottom-4 z-10 flex justify-end">
          <Button
            size="lg"
            className="shadow-lg"
            disabled={isPending || !dirty || uploading}
            onClick={() =>
              run(
                () =>
                  apiClient.studio["landing-page"].$patch({
                    json: {
                      ...page,
                      coverUrl: page.coverUrl ?? "",
                      instagram: page.instagram ?? "",
                      whatsapp: page.whatsapp ?? "",
                      phone: page.phone ?? "",
                    },
                  }),
                { success: "Landing page saved" },
              )
            }
          >
            {isPending ? "Saving…" : dirty ? "Save changes" : "Saved"}
          </Button>
        </div>
      </div>

      <div className="lg:sticky lg:top-6 lg:self-start">
        <p className="mb-3 text-xs font-semibold uppercase tracking-wider text-slate-500">
          Preview
        </p>
        <div className="mx-auto w-[300px] rounded-[2.5rem] border-[10px] border-slate-900 bg-slate-900 shadow-xl">
          <div className="relative h-[600px] overflow-hidden rounded-[1.9rem] bg-white">
            <div className="absolute top-2 left-1/2 z-10 h-5 w-24 -translate-x-1/2 rounded-full bg-slate-900" />
            <div className="h-full overflow-y-auto scrollbar-none">
              <div className="aspect-[16/9] bg-gradient-to-br from-primary/15 via-primary/5 to-white">
                {page.coverUrl ? (
                  // biome-ignore lint/performance/noImgElement: preview of uploaded cover
                  <img
                    src={page.coverUrl}
                    alt=""
                    className="h-full w-full object-cover"
                  />
                ) : (
                  <div className="flex h-full items-center justify-center text-3xl font-semibold text-primary/40">
                    {studioName.slice(0, 1).toUpperCase()}
                  </div>
                )}
              </div>
              <div className="space-y-2 p-4">
                <p className="text-[9px] font-medium uppercase tracking-wider text-primary">
                  {studioName}
                </p>
                <p className="text-base font-semibold leading-tight">
                  {page.headline || "Your headline"}
                </p>
                {page.subtext && (
                  <p className="text-[11px] text-muted-foreground">
                    {page.subtext}
                  </p>
                )}
                <div className="space-y-1.5 pt-2">
                  {[
                    "Your name",
                    "Phone / WhatsApp",
                    ...landingFieldValues
                      .filter((f) => page.fields.includes(f))
                      .map((f) => landingFieldLabels[f]),
                  ].map((label) => (
                    <div
                      key={label}
                      className={cn(
                        "rounded-sm border border-slate-200 px-2.5 text-[10px] text-slate-400",
                        label === landingFieldLabels.message
                          ? "h-12 pt-1.5"
                          : "flex h-7 items-center",
                      )}
                    >
                      {label}
                    </div>
                  ))}
                  <div className="flex h-8 items-center justify-center rounded-lg bg-primary text-[11px] font-medium text-primary-foreground">
                    {page.buttonLabel || "Send enquiry"}
                  </div>
                </div>
                <div className="pt-3">
                  <LandingContactLinks
                    compact
                    studioName={studioName}
                    contacts={{
                      instagram: page.instagram
                        ? parseInstagramHandle(page.instagram)
                        : null,
                      whatsapp: page.whatsapp
                        ? normalizePhoneNumber(page.whatsapp)
                        : null,
                      phone: page.phone
                        ? normalizePhoneNumber(page.phone)
                        : null,
                    }}
                  />
                </div>
              </div>
            </div>
          </div>
        </div>
      </div>
    </div>
  );
}
