"use client";

import { Building2, Camera, Check } from "lucide-react";
import { useRouter } from "next/navigation";
import { useState } from "react";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { apiClient } from "@/lib/api-client";
import { cn } from "@/lib/utils";
import type { StudioKind } from "@/zod/schema/studio";
import { FormField, readText, useStudioAction } from "./studio-form";
import { StudioCard } from "./studio-ui";

const kindOptions: {
  value: StudioKind;
  title: string;
  description: string;
  icon: typeof Camera;
}[] = [
  {
    value: "solo",
    title: "I shoot solo",
    description: "Freelancer who sometimes hires second shooters.",
    icon: Camera,
  },
  {
    value: "studio",
    title: "I run a studio",
    description: "A team of photographers, filmmakers and editors.",
    icon: Building2,
  },
];

type StudioProfileValues = {
  name: string;
  kind: StudioKind;
  phone: string | null;
  city: string | null;
};

function StudioProfileFields({
  defaults,
  kind,
  onKindChange,
}: {
  defaults: Partial<StudioProfileValues>;
  kind: StudioKind;
  onKindChange: (kind: StudioKind) => void;
}) {
  return (
    <>
      <fieldset className="grid gap-3 sm:grid-cols-2">
        <legend className="mb-2 text-xs font-medium text-slate-700">
          How do you work?
        </legend>
        {kindOptions.map((option) => {
          const Icon = option.icon;
          const selected = option.value === kind;

          return (
            <label
              key={option.value}
              className={cn(
                "relative flex cursor-pointer flex-col gap-2 rounded-xl border p-4 transition-colors",
                selected
                  ? "border-primary bg-primary/5 ring-1 ring-primary"
                  : "border-slate-200 hover:border-slate-300",
              )}
            >
              <input
                type="radio"
                name="kind"
                value={option.value}
                checked={selected}
                onChange={() => onKindChange(option.value)}
                className="sr-only"
              />
              <span className="flex items-center justify-between">
                <span
                  className={cn(
                    "flex size-9 items-center justify-center rounded-lg",
                    selected
                      ? "bg-primary text-primary-foreground"
                      : "bg-slate-100 text-slate-600",
                  )}
                >
                  <Icon className="size-4" />
                </span>
                {selected && <Check className="size-4 text-primary" />}
              </span>
              <span className="text-sm font-semibold">{option.title}</span>
              <span className="text-xs text-muted-foreground">
                {option.description}
              </span>
            </label>
          );
        })}
      </fieldset>

      <FormField
        label={kind === "studio" ? "Studio name" : "Business name"}
        required
      >
        {(id) => (
          <Input
            id={id}
            name="name"
            required
            maxLength={120}
            defaultValue={defaults.name ?? ""}
            placeholder="Moments Photography"
          />
        )}
      </FormField>

      <div className="grid gap-4 sm:grid-cols-2">
        <FormField label="WhatsApp number">
          {(id) => (
            <Input
              id={id}
              name="phone"
              type="tel"
              maxLength={30}
              defaultValue={defaults.phone ?? ""}
              placeholder="+91 98200 12345"
            />
          )}
        </FormField>
        <FormField label="City">
          {(id) => (
            <Input
              id={id}
              name="city"
              maxLength={80}
              defaultValue={defaults.city ?? ""}
              placeholder="Pune"
            />
          )}
        </FormField>
      </div>
    </>
  );
}

function readProfile(form: HTMLFormElement, kind: StudioKind) {
  const data = new FormData(form);
  return {
    name: readText(data, "name"),
    kind,
    phone: readText(data, "phone"),
    city: readText(data, "city"),
  };
}

export function StudioOnboardingForm({ defaultName }: { defaultName: string }) {
  const router = useRouter();
  const [kind, setKind] = useState<StudioKind>("solo");
  const { run, isPending } = useStudioAction();

  return (
    <StudioCard className="p-6 sm:p-8">
      <form
        className="flex flex-col gap-5"
        onSubmit={async (event) => {
          event.preventDefault();
          const json = readProfile(event.currentTarget, kind);
          await run(() => apiClient.studio.$post({ json }), {
            onSuccess: () => router.replace("/studio"),
          });
        }}
      >
        <StudioProfileFields
          defaults={{ name: defaultName ? `${defaultName} Photography` : "" }}
          kind={kind}
          onKindChange={setKind}
        />
        <Button type="submit" size="lg" className="h-11" disabled={isPending}>
          {isPending ? "Setting up…" : "Open my workspace"}
        </Button>
      </form>
    </StudioCard>
  );
}

export function StudioSettingsForm({
  defaults,
}: {
  defaults: StudioProfileValues;
}) {
  const [kind, setKind] = useState<StudioKind>(defaults.kind);
  const { run, isPending } = useStudioAction();

  return (
    <form
      className="flex flex-col gap-5"
      onSubmit={async (event) => {
        event.preventDefault();
        const json = readProfile(event.currentTarget, kind);
        await run(() => apiClient.studio.$patch({ json }), {
          success: "Settings saved",
        });
      }}
    >
      <StudioProfileFields
        defaults={defaults}
        kind={kind}
        onKindChange={setKind}
      />
      <div>
        <Button type="submit" disabled={isPending}>
          {isPending ? "Saving…" : "Save changes"}
        </Button>
      </div>
    </form>
  );
}
