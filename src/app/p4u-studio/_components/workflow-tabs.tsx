"use client";

import { Check } from "lucide-react";
import { useState } from "react";
import { Placeholder } from "@/components/marketing/marketing-ui";
import { cn } from "@/lib/utils";
import { WORKFLOW_TABS } from "./content";

export function WorkflowTabs() {
  const [activeId, setActiveId] = useState(WORKFLOW_TABS[0].id);
  const active =
    WORKFLOW_TABS.find((tab) => tab.id === activeId) ?? WORKFLOW_TABS[0];

  return (
    <>
      <div className="flex flex-col gap-8 lg:flex-row lg:items-center lg:justify-between">
        <h2 className="text-5xl leading-[1.05] font-medium tracking-tight text-neutral-900 sm:text-6xl">
          Photography
          <br />
          CRM
        </h2>
        <div
          role="tablist"
          aria-label="P4U Studio workflow"
          className="grid grid-cols-2 gap-3 sm:flex sm:flex-wrap sm:gap-7"
        >
          {WORKFLOW_TABS.map((tab) => {
            const selected = tab.id === active.id;
            return (
              <button
                key={tab.id}
                type="button"
                role="tab"
                id={`tab-${tab.id}`}
                aria-selected={selected}
                aria-controls={`panel-${tab.id}`}
                onClick={() => setActiveId(tab.id)}
                className={cn(
                  "h-14 rounded-full px-10 text-lg font-medium text-white transition sm:h-[88px] sm:min-w-52 sm:text-2xl",
                  selected
                    ? "bg-neutral-700"
                    : "bg-neutral-900 hover:bg-neutral-800",
                )}
              >
                {tab.label}
              </button>
            );
          })}
        </div>
      </div>

      <div
        role="tabpanel"
        id={`panel-${active.id}`}
        aria-labelledby={`tab-${active.id}`}
        className="mt-16 grid items-center gap-12 lg:mt-28 lg:grid-cols-2 lg:gap-16"
      >
        <div className="rounded-[32px] bg-white p-6 shadow-sm sm:p-12">
          <Placeholder
            label={active.placeholder}
            className="aspect-[6/5] w-full"
          />
        </div>

        <div className="text-center lg:px-6">
          <h3 className="text-4xl leading-tight font-medium tracking-tight text-neutral-900 sm:text-5xl">
            {active.title}
          </h3>
          <p className="mx-auto mt-8 max-w-xl text-left text-lg leading-relaxed text-neutral-800 sm:text-xl">
            {active.description}
          </p>
          <ul className="mt-8 space-y-4">
            {active.highlights.map((item) => (
              <li
                key={item}
                className="flex items-center justify-center gap-2 text-lg text-neutral-900 sm:text-xl"
              >
                <Check className="size-5 shrink-0" aria-hidden />
                {item}
              </li>
            ))}
          </ul>
        </div>
      </div>
    </>
  );
}
