"use client";

import {
  Archive,
  ArchiveRestore,
  ArrowLeft,
  Check,
  Copy,
  ExternalLink,
  ImagePlus,
  Layers,
  Loader2,
  Lock,
  Monitor,
  Palette,
  Save,
  Settings2,
  Smartphone,
  Trash2,
} from "lucide-react";
import type { Route } from "next";
import Link from "next/link";
import { useEffect, useRef, useState } from "react";
import { toast } from "sonner";
import { useStudioAction } from "@/components/studio/studio-form";
import { Pill } from "@/components/studio/studio-ui";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { apiClient } from "@/lib/api-client";
import { readApiResponse } from "@/lib/api-response";
import {
  DELIVERY_THEMES,
  deliveryFontLabels,
  deliveryPath,
  deliveryStatusLabels,
  deliveryStatusStyles,
} from "@/lib/delivery";
import { imageUploadAccept, maxImageUploadSizeBytes } from "@/lib/imagekit";
import { cn } from "@/lib/utils";
import {
  type DeliveryBlock,
  type DeliveryContentInput,
  type DeliveryDesign,
  type DeliveryStatus,
  type DeliveryTheme,
  deliveryFontValues,
} from "@/zod/schema/studio-delivery";
import { DeliveryBlocksEditor } from "./delivery-block-editor";
import {
  DeliveryDeviceFrame,
  type PreviewDevice,
} from "./delivery-device-frame";
import { DeliveryPageView } from "./delivery-page-view";
import { DeliveryThemePicker } from "./delivery-theme-picker";

export type EditableDelivery = {
  id: string;
  slug: string;
  name: string;
  status: DeliveryStatus;
  theme: DeliveryTheme;
  design: DeliveryDesign;
  blocks: DeliveryBlock[];
  password: { hint: string | null } | null;
};

type Tab = "design" | "blocks" | "settings";

const tabs: { value: Tab; label: string; icon: typeof Palette }[] = [
  { value: "design", label: "Design", icon: Palette },
  { value: "blocks", label: "Blocks", icon: Layers },
  { value: "settings", label: "Settings", icon: Settings2 },
];

function toContent(delivery: EditableDelivery): DeliveryContentInput {
  return {
    name: delivery.name,
    theme: delivery.theme,
    design: delivery.design,
    blocks: delivery.blocks,
  };
}

async function uploadImage(file: File) {
  if (file.size > maxImageUploadSizeBytes) {
    throw new Error("Please choose an image under 8 MB.");
  }

  const body = new FormData();
  body.set("file", file);
  body.set("uploadKind", "studioCover");
  const response = await fetch("/api/uploads/images", {
    method: "POST",
    body,
    credentials: "include",
  });
  const { errorMessage, payload } = await readApiResponse<{ url?: string }>(
    response,
  );

  if (!response.ok || !payload?.url) {
    throw new Error(errorMessage ?? "Upload failed.");
  }
  return payload.url;
}

export function DeliveryEditor({
  delivery,
  studioName,
  project,
}: {
  delivery: EditableDelivery;
  studioName: string;
  project: { id: string; name: string } | null;
}) {
  const [saved, setSaved] = useState(() => toContent(delivery));
  const [content, setContent] = useState(saved);
  const [tab, setTab] = useState<Tab>("blocks");
  const [device, setDevice] = useState<PreviewDevice>("mobile");
  const [themeOpen, setThemeOpen] = useState(false);
  const { run, isPending } = useStudioAction();

  const dirty = JSON.stringify(content) !== JSON.stringify(saved);

  useEffect(() => {
    if (!dirty) return;
    const warn = (event: BeforeUnloadEvent) => event.preventDefault();
    window.addEventListener("beforeunload", warn);
    return () => window.removeEventListener("beforeunload", warn);
  }, [dirty]);

  const setDesign = (design: Partial<DeliveryDesign>) =>
    setContent((current) => ({
      ...current,
      design: { ...current.design, ...design },
    }));

  async function save() {
    const snapshot = content;
    await run(
      () =>
        apiClient.studio.deliveries[":id"].$put({
          param: { id: delivery.id },
          json: snapshot,
        }),
      { success: "Page saved", onSuccess: () => setSaved(snapshot) },
    );
  }

  return (
    <div className="flex flex-col gap-5">
      <div className="flex flex-wrap items-center gap-3">
        <Button asChild variant="ghost" size="icon" aria-label="Back">
          <Link href="/studio/deliverables">
            <ArrowLeft />
          </Link>
        </Button>
        <div className="min-w-0 flex-1">
          <div className="flex items-center gap-2">
            <h1 className="truncate text-xl font-semibold tracking-tight">
              {content.name || "Untitled page"}
            </h1>
            <Pill className={deliveryStatusStyles[delivery.status]}>
              {deliveryStatusLabels[delivery.status]}
            </Pill>
            {delivery.password && (
              <Lock
                className="size-3.5 text-muted-foreground"
                aria-label="Password protected"
              />
            )}
          </div>
          <p className="truncate text-sm text-muted-foreground">
            {deliveryPath(delivery.slug)}
            {project && (
              <>
                {" · "}
                <Link
                  href={`/studio/projects/${project.id}` as Route}
                  className="hover:text-foreground hover:underline"
                >
                  {project.name}
                </Link>
              </>
            )}
          </p>
        </div>

        <DeviceToggle device={device} onChange={setDevice} />
        <Button onClick={save} disabled={!dirty || isPending}>
          {isPending ? <Loader2 className="animate-spin" /> : <Save />}
          {dirty ? "Save" : "Saved"}
        </Button>
        <Button asChild variant="outline">
          <a
            href={deliveryPath(delivery.slug)}
            target="_blank"
            rel="noreferrer"
          >
            <ExternalLink />
            View
          </a>
        </Button>
      </div>

      <div className="grid gap-6 lg:grid-cols-[minmax(0,400px)_minmax(0,1fr)]">
        <div className="min-w-0 rounded-xl border border-slate-200 bg-white">
          <div className="grid grid-cols-3 border-b border-slate-200">
            {tabs.map(({ value, label, icon: Icon }) => (
              <button
                key={value}
                type="button"
                onClick={() => setTab(value)}
                className={cn(
                  "-mb-px flex items-center justify-center gap-2 border-b-2 px-3 py-3 text-sm font-medium transition-colors",
                  tab === value
                    ? "border-primary text-primary"
                    : "border-transparent text-muted-foreground hover:text-foreground",
                )}
              >
                <Icon className="size-4" />
                {label}
              </button>
            ))}
          </div>

          <div className="p-4">
            {tab === "design" && (
              <DesignPanel
                theme={content.theme}
                design={content.design}
                onOpenThemes={() => setThemeOpen(true)}
                onChange={setDesign}
              />
            )}
            {tab === "blocks" && (
              <DeliveryBlocksEditor
                blocks={content.blocks}
                onChange={(blocks) =>
                  setContent((current) => ({ ...current, blocks }))
                }
              />
            )}
            {tab === "settings" && (
              <SettingsPanel
                delivery={delivery}
                name={content.name}
                onNameChange={(name) =>
                  setContent((current) => ({ ...current, name }))
                }
              />
            )}
          </div>
        </div>

        <div className="min-w-0 rounded-xl bg-slate-100/70 p-4 sm:p-6 lg:sticky lg:top-6 lg:self-start">
          <DeliveryDeviceFrame
            device={device}
            className={device === "mobile" ? "h-[720px]" : "h-[640px]"}
          >
            <DeliveryPageView
              name={content.name}
              studioName={studioName}
              theme={content.theme}
              design={content.design}
              blocks={content.blocks}
            />
          </DeliveryDeviceFrame>
          {dirty && (
            <p className="mt-3 text-center text-xs text-muted-foreground">
              Preview shows unsaved changes. Save to update the live page.
            </p>
          )}
        </div>
      </div>

      <DeliveryThemePicker
        open={themeOpen}
        onOpenChange={setThemeOpen}
        current={content.theme}
        name={content.name}
        studioName={studioName}
        design={content.design}
        blocks={content.blocks}
        onConfirm={(theme) =>
          setContent((current) => ({
            ...current,
            theme,
            design: {
              ...current.design,
              font: DELIVERY_THEMES[theme].font,
              hue: DELIVERY_THEMES[theme].hue,
            },
          }))
        }
      />
    </div>
  );
}

function DeviceToggle({
  device,
  onChange,
}: {
  device: PreviewDevice;
  onChange: (device: PreviewDevice) => void;
}) {
  return (
    <div className="inline-flex rounded-lg border border-slate-200 bg-white p-0.5">
      {(["mobile", "desktop"] as const).map((value) => {
        const Icon = value === "mobile" ? Smartphone : Monitor;
        return (
          <button
            key={value}
            type="button"
            onClick={() => onChange(value)}
            aria-label={
              value === "mobile" ? "Mobile preview" : "Desktop preview"
            }
            aria-pressed={device === value}
            className={cn(
              "rounded-md p-1.5 transition-colors",
              device === value
                ? "bg-slate-950 text-white"
                : "text-muted-foreground hover:text-foreground",
            )}
          >
            <Icon className="size-4" />
          </button>
        );
      })}
    </div>
  );
}

// ---------------------------------------------------------------------------
// Design
// ---------------------------------------------------------------------------

function PanelSection({
  title,
  children,
}: {
  title: string;
  children: React.ReactNode;
}) {
  return (
    <section className="space-y-2.5">
      <h3 className="text-xs font-semibold uppercase tracking-wider text-slate-500">
        {title}
      </h3>
      {children}
    </section>
  );
}

function DesignPanel({
  theme,
  design,
  onOpenThemes,
  onChange,
}: {
  theme: DeliveryTheme;
  design: DeliveryDesign;
  onOpenThemes: () => void;
  onChange: (design: Partial<DeliveryDesign>) => void;
}) {
  return (
    <div className="space-y-6">
      <PanelSection title="Theme">
        <div className="flex items-center gap-3 rounded-xl border border-slate-200 p-3">
          <div
            className={cn(
              "size-12 shrink-0 rounded-lg ring-1 ring-black/5",
              theme === "classic" && "bg-white",
              theme === "noir" && "bg-neutral-900",
              theme === "heirloom" && "bg-[#f7f1e6]",
            )}
          >
            <div
              className="m-2 h-3 rounded-sm"
              style={{ background: `hsl(${design.hue} 45% 70%)` }}
            />
          </div>
          <div className="min-w-0 flex-1">
            <p className="text-sm font-semibold">
              {DELIVERY_THEMES[theme].label}
            </p>
            <p className="line-clamp-2 text-xs text-muted-foreground">
              {DELIVERY_THEMES[theme].description}
            </p>
          </div>
          <Button variant="outline" size="sm" onClick={onOpenThemes}>
            Change
          </Button>
        </div>
      </PanelSection>

      <PanelSection title="Logo or profile photo">
        <ImagePicker
          url={design.avatarUrl}
          shape="circle"
          onChange={(avatarUrl) => onChange({ avatarUrl })}
        />
      </PanelSection>

      <PanelSection title="Cover photo">
        <ImagePicker
          url={design.coverUrl}
          shape="wide"
          onChange={(coverUrl) => onChange({ coverUrl })}
        />
      </PanelSection>

      <PanelSection title="Font">
        <div className="grid grid-cols-3 gap-2">
          {deliveryFontValues.map((font) => (
            <button
              key={font}
              type="button"
              onClick={() => onChange({ font })}
              className={cn(
                "rounded-lg border px-2 py-2.5 text-sm transition-colors",
                design.font === font
                  ? "border-primary bg-primary/5 text-primary"
                  : "border-slate-200 hover:border-slate-300",
              )}
              style={{
                fontFamily:
                  font === "serif"
                    ? "var(--font-playfair-display), Georgia, serif"
                    : font === "modern"
                      ? "var(--font-inter), system-ui, sans-serif"
                      : "var(--font-sans), system-ui, sans-serif",
              }}
            >
              {deliveryFontLabels[font]}
            </button>
          ))}
        </div>
      </PanelSection>

      <PanelSection title="Accent colour">
        <input
          type="range"
          min={0}
          max={360}
          value={design.hue}
          onChange={(event) => onChange({ hue: Number(event.target.value) })}
          aria-label="Accent colour"
          className="h-3 w-full cursor-pointer appearance-none rounded-full"
          style={{
            background:
              "linear-gradient(to right, hsl(0 60% 75%), hsl(60 60% 75%), hsl(120 60% 75%), hsl(180 60% 75%), hsl(240 60% 75%), hsl(300 60% 75%), hsl(360 60% 75%))",
          }}
        />
        <p className="text-xs text-muted-foreground">
          Tints link cards and highlights.
        </p>
      </PanelSection>
    </div>
  );
}

function ImagePicker({
  url,
  shape,
  onChange,
}: {
  url: string | null;
  shape: "circle" | "wide";
  onChange: (url: string | null) => void;
}) {
  const fileRef = useRef<HTMLInputElement>(null);
  const [uploading, setUploading] = useState(false);

  async function handleFile(file: File) {
    setUploading(true);
    try {
      onChange(await uploadImage(file));
    } catch (error) {
      toast.error(error instanceof Error ? error.message : "Upload failed.");
    } finally {
      setUploading(false);
    }
  }

  return (
    <div
      className={cn(
        "flex gap-3",
        shape === "circle" ? "items-center" : "flex-col",
      )}
    >
      <div
        className={cn(
          "flex shrink-0 items-center justify-center overflow-hidden bg-slate-100 text-slate-400",
          shape === "circle"
            ? "size-16 rounded-full"
            : "aspect-[16/9] w-full rounded-xl",
        )}
      >
        {uploading ? (
          <Loader2 className="size-5 animate-spin" />
        ) : url ? (
          // biome-ignore lint/performance/noImgElement: uploaded asset on an external host
          <img src={url} alt="" className="size-full object-cover" />
        ) : (
          <ImagePlus className="size-5" />
        )}
      </div>
      <div className="flex gap-2">
        <Button
          type="button"
          size="sm"
          disabled={uploading}
          onClick={() => fileRef.current?.click()}
        >
          {url ? "Replace" : "Upload"}
        </Button>
        {url && (
          <Button
            type="button"
            variant="outline"
            size="sm"
            disabled={uploading}
            onClick={() => onChange(null)}
          >
            <Trash2 />
            Remove
          </Button>
        )}
      </div>
      <input
        ref={fileRef}
        type="file"
        accept={imageUploadAccept}
        className="hidden"
        onChange={(event) => {
          const file = event.target.files?.[0];
          if (file) void handleFile(file);
          event.target.value = "";
        }}
      />
    </div>
  );
}

// ---------------------------------------------------------------------------
// Settings
// ---------------------------------------------------------------------------

function SettingsPanel({
  delivery,
  name,
  onNameChange,
}: {
  delivery: EditableDelivery;
  name: string;
  onNameChange: (name: string) => void;
}) {
  const { run, isPending } = useStudioAction();
  const [origin, setOrigin] = useState("");
  const [copied, setCopied] = useState(false);
  const [password, setPassword] = useState("");
  const [confirm, setConfirm] = useState("");
  const [hint, setHint] = useState(delivery.password?.hint ?? "");

  useEffect(() => setOrigin(window.location.origin), []);

  const url = `${origin}${deliveryPath(delivery.slug)}`;
  const isLive = delivery.status === "live";
  const isArchived = delivery.status === "archived";
  const passwordMismatch = confirm.length > 0 && password !== confirm;

  function setStatus(status: DeliveryStatus, success: string) {
    return run(
      () =>
        apiClient.studio.deliveries[":id"].status.$patch({
          param: { id: delivery.id },
          json: { status },
        }),
      { success },
    );
  }

  return (
    <div className="space-y-6">
      <PanelSection title="Page title">
        <Input
          value={name}
          maxLength={80}
          onChange={(event) => onNameChange(event.target.value)}
          placeholder="e.g. Amit & Anagha"
        />
        <p className="text-xs text-muted-foreground">
          Shown at the top of the page. Save to apply.
        </p>
      </PanelSection>

      <PanelSection title="Public link">
        <div className="flex gap-2">
          <Input readOnly value={url} className="bg-slate-50 text-xs" />
          <Button
            type="button"
            variant="outline"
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
      </PanelSection>

      <div className="flex items-center justify-between gap-4 rounded-xl border border-slate-200 p-4">
        <div>
          <p className="text-sm font-medium">Make page live</p>
          <p className="text-xs text-muted-foreground">
            {isLive
              ? "Anyone with the link can open it."
              : "Only you can see drafts, as a preview."}
          </p>
        </div>
        <button
          type="button"
          role="switch"
          aria-checked={isLive}
          aria-label="Make page live"
          disabled={isPending || isArchived}
          onClick={() =>
            setStatus(
              isLive ? "draft" : "live",
              isLive ? "Page moved back to draft" : "Page is live",
            )
          }
          className={cn(
            "relative h-6 w-11 shrink-0 rounded-full transition-colors disabled:opacity-50",
            isLive ? "bg-emerald-500" : "bg-slate-300",
          )}
        >
          <span
            className={cn(
              "absolute top-0.5 left-0.5 size-5 rounded-full bg-white shadow transition-transform",
              isLive && "translate-x-5",
            )}
          />
        </button>
      </div>

      <PanelSection title="Password protection">
        <div className="space-y-2.5 rounded-xl border border-slate-200 p-4">
          <p className="text-sm">
            {delivery.password ? (
              <>
                <Lock className="mr-1.5 inline size-3.5" />
                Protected
                {delivery.password.hint && (
                  <span className="text-muted-foreground">
                    {" "}
                    · Hint: {delivery.password.hint}
                  </span>
                )}
              </>
            ) : (
              <span className="text-muted-foreground">
                No password: anyone with the link can view.
              </span>
            )}
          </p>
          <div className="space-y-1.5">
            <Label className="text-xs">
              {delivery.password ? "New password" : "Password"}
            </Label>
            <Input
              type="password"
              autoComplete="new-password"
              value={password}
              onChange={(event) => setPassword(event.target.value)}
            />
          </div>
          <div className="space-y-1.5">
            <Label className="text-xs">Confirm password</Label>
            <Input
              type="password"
              autoComplete="new-password"
              value={confirm}
              aria-invalid={passwordMismatch || undefined}
              onChange={(event) => setConfirm(event.target.value)}
            />
            {passwordMismatch && (
              <p className="text-xs text-destructive">Passwords don't match.</p>
            )}
          </div>
          <div className="space-y-1.5">
            <Label className="text-xs">Hint for your client (optional)</Label>
            <Input
              value={hint}
              maxLength={80}
              placeholder="e.g. Your wedding date"
              onChange={(event) => setHint(event.target.value)}
            />
          </div>
          <div className="flex flex-wrap gap-2 pt-1">
            <Button
              type="button"
              size="sm"
              disabled={
                isPending || password.length < 4 || password !== confirm
              }
              onClick={async () => {
                const ok = await run(
                  () =>
                    apiClient.studio.deliveries[":id"].password.$put({
                      param: { id: delivery.id },
                      json: { password, hint: hint || null },
                    }),
                  { success: "Password saved" },
                );
                if (ok) {
                  setPassword("");
                  setConfirm("");
                }
              }}
            >
              {delivery.password ? "Update password" : "Set password"}
            </Button>
            {delivery.password && (
              <Button
                type="button"
                size="sm"
                variant="outline"
                disabled={isPending}
                onClick={() =>
                  run(
                    () =>
                      apiClient.studio.deliveries[":id"].password.$delete({
                        param: { id: delivery.id },
                      }),
                    { success: "Password removed" },
                  )
                }
              >
                Remove password
              </Button>
            )}
          </div>
          <p className="text-xs text-muted-foreground">
            Passwords are stored encrypted, so share it with your client
            yourself. Changing it signs out anyone who already unlocked the
            page.
          </p>
        </div>
      </PanelSection>

      <div className="flex items-center justify-between gap-4 rounded-xl border border-slate-200 p-4">
        <div>
          <p className="text-sm font-medium">
            {isArchived ? "Restore page" : "Archive page"}
          </p>
          <p className="text-xs text-muted-foreground">
            {isArchived
              ? "Brings it back as a draft."
              : "Takes the page offline and moves it to Archived."}
          </p>
        </div>
        <Button
          type="button"
          variant="outline"
          size="sm"
          disabled={isPending}
          onClick={() =>
            isArchived
              ? setStatus("draft", "Page restored as a draft")
              : setStatus("archived", "Page archived")
          }
        >
          {isArchived ? <ArchiveRestore /> : <Archive />}
          {isArchived ? "Restore" : "Archive"}
        </Button>
      </div>
    </div>
  );
}
