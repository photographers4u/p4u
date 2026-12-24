"use client";

import { ArrowDown, ArrowUp, Plus, RotateCcw, Trash2 } from "lucide-react";
import { useRouter } from "next/navigation";
import { useState } from "react";
import { toast } from "sonner";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Textarea } from "@/components/ui/textarea";
import { apiClient } from "@/lib/api-client";
import { readApiResponse } from "@/lib/api-response";
import {
  CONTRACT_PLACEHOLDERS,
  type ContractSection,
  defaultContractTemplate,
} from "@/lib/studio-contract";
import { StudioCard } from "./studio-ui";

type Draft = ContractSection & { key: string };

function toDrafts(sections: ContractSection[]): Draft[] {
  return sections.map((section) => ({
    ...section,
    key: crypto.randomUUID(),
  }));
}

/**
 * Settings -> Contract. Studios edit the clauses every project's contract
 * starts with. Signed contracts keep the wording they were signed with, so
 * edits only affect contracts signed from now on.
 */
export function ContractTemplateEditor({
  template,
}: {
  template: ContractSection[] | null;
}) {
  const router = useRouter();
  const [sections, setSections] = useState<Draft[]>(() =>
    toDrafts(template?.length ? template : defaultContractTemplate()),
  );
  const [saving, setSaving] = useState(false);
  const isCustom = Boolean(template?.length);

  const update = (key: string, patch: Partial<ContractSection>) =>
    setSections((rows) =>
      rows.map((row) => (row.key === key ? { ...row, ...patch } : row)),
    );

  const move = (index: number, by: -1 | 1) =>
    setSections((rows) => {
      const next = [...rows];
      const [row] = next.splice(index, 1);
      next.splice(index + by, 0, row);
      return next;
    });

  async function save(value: ContractSection[] | null, success: string) {
    setSaving(true);
    try {
      const response = await apiClient.studio["contract-template"].$put({
        json: { sections: value },
      });
      const { errorMessage } = await readApiResponse(response);
      if (!response.ok) {
        toast.error(errorMessage ?? "Couldn't save the contract.");
        return;
      }
      toast.success(success);
      router.refresh();
    } catch {
      toast.error("Network error. Please try again.");
    } finally {
      setSaving(false);
    }
  }

  return (
    <StudioCard className="max-w-3xl p-6">
      <div className="flex flex-wrap items-start justify-between gap-3">
        <div>
          <h2 className="font-semibold text-slate-950">
            {isCustom ? "Your contract" : "Standard contract"}
          </h2>
          <p className="mt-1 max-w-xl text-sm text-muted-foreground">
            Every project&apos;s contract starts with these clauses. Use{" "}
            <code className="rounded bg-slate-100 px-1">
              {CONTRACT_PLACEHOLDERS.studio}
            </code>{" "}
            and{" "}
            <code className="rounded bg-slate-100 px-1">
              {CONTRACT_PLACEHOLDERS.client}
            </code>{" "}
            for the names. Contracts already signed keep the wording they were
            signed with.
          </p>
        </div>
        {isCustom && (
          <Button
            variant="ghost"
            size="sm"
            disabled={saving}
            onClick={() => {
              setSections(toDrafts(defaultContractTemplate()));
              void save(null, "Back to the standard contract");
            }}
          >
            <RotateCcw />
            Use standard
          </Button>
        )}
      </div>

      <ol className="mt-5 space-y-4">
        {sections.map((section, index) => (
          <li
            key={section.key}
            className="rounded-lg border border-slate-200 p-3"
          >
            <div className="flex items-center gap-2">
              <span className="w-6 text-sm font-medium text-muted-foreground">
                {index + 1}.
              </span>
              <Input
                aria-label={`Clause ${index + 1} title`}
                value={section.title}
                maxLength={120}
                onChange={(event) =>
                  update(section.key, { title: event.target.value })
                }
              />
              <Button
                variant="ghost"
                size="icon"
                aria-label="Move up"
                disabled={index === 0}
                onClick={() => move(index, -1)}
              >
                <ArrowUp />
              </Button>
              <Button
                variant="ghost"
                size="icon"
                aria-label="Move down"
                disabled={index === sections.length - 1}
                onClick={() => move(index, 1)}
              >
                <ArrowDown />
              </Button>
              <Button
                variant="ghost"
                size="icon"
                aria-label="Remove clause"
                disabled={sections.length === 1}
                onClick={() =>
                  setSections((rows) =>
                    rows.filter((row) => row.key !== section.key),
                  )
                }
              >
                <Trash2 />
              </Button>
            </div>
            <Textarea
              aria-label={`Clause ${index + 1} text`}
              className="mt-2"
              rows={4}
              maxLength={4000}
              value={section.body}
              onChange={(event) =>
                update(section.key, { body: event.target.value })
              }
            />
          </li>
        ))}
      </ol>

      <div className="mt-4 flex flex-wrap justify-between gap-2">
        <Button
          variant="outline"
          disabled={sections.length >= 30}
          onClick={() =>
            setSections((rows) => [
              ...rows,
              { key: crypto.randomUUID(), title: "", body: "" },
            ])
          }
        >
          <Plus />
          Add clause
        </Button>
        <Button
          disabled={saving}
          onClick={() => {
            const cleaned = sections.map(({ title, body }) => ({
              title: title.trim(),
              body: body.trim(),
            }));
            if (cleaned.some((row) => !row.title || !row.body)) {
              toast.error("Every clause needs a title and text.");
              return;
            }
            void save(cleaned, "Contract saved");
          }}
        >
          Save contract
        </Button>
      </div>
    </StudioCard>
  );
}
