import { ChevronDown, FolderOpen, Globe, type LucideIcon } from "lucide-react";
import type { Metadata } from "next";
import { headers } from "next/headers";
import type * as React from "react";
import { AccountForm } from "@/components/forms/account/index";
import { ChangePasswordForm } from "@/components/forms/change-password";
import { SignOutButton } from "@/components/sign-out-button";
import { ContractTemplateEditor } from "@/components/studio/contract-template-editor";
import { NotificationSettings } from "@/components/studio/notification-settings";
import { PaymentInvoiceSettings } from "@/components/studio/payment-invoice-settings";
import { QuoteSettingsForm } from "@/components/studio/quote-settings-form";
import { StudioSettingsForm } from "@/components/studio/studio-onboarding-form";
import { StudioPackagesEditor } from "@/components/studio/studio-packages-editor";
import { StudioServicesEditor } from "@/components/studio/studio-services-editor";
import {
  EmptyState,
  LinkTabs,
  StudioCard,
  StudioPageHeader,
} from "@/components/studio/studio-ui";
import { TeamAccessSettings } from "@/components/studio/team-access-settings";
import { env } from "@/lib/env";
import type { SearchParamsRecord } from "@/lib/search-params";
import {
  crewSlotLabels,
  DEFAULT_INVOICE_SETTINGS,
  DEFAULT_PAYMENT_MODES,
  DEFAULT_SPLIT_TEMPLATE,
  deliverableTypeLabels,
  eventServiceLabels,
  memberRoleLabels,
} from "@/lib/studio";
import { getAccountNotice } from "@/server/account/account-notice";
import { studioMemberDal } from "@/server/db/dal/studio";
import { getAccountOverview } from "@/server/services/account";
import { getStudioPageContext } from "@/server/services/studio";
import { getQuoteSettings } from "@/server/services/studio-ops";
import { getStudioServices } from "@/server/services/studio-services";
import {
  crewSlotValues,
  deliverableTypeValues,
  eventServiceValues,
} from "@/zod/schema/studio";

export const metadata: Metadata = { title: "Settings" };

const TABS = {
  services: "Services",
  packages: "Packages",
  payments: "Payment & invoice",
  contract: "Contract",
  documents: "Documents library",
  access: "Team access",
  domain: "Custom domain",
  workspace: "Workspace",
  account: "Account",
  security: "Security",
} as const;
type Tab = keyof typeof TABS;

const DEFAULT_TAB: Tab = "services";

/** Tabs whose features are still to come. */
const COMING_SOON: Partial<
  Record<Tab, { icon: LucideIcon; description: string }>
> = {
  documents: {
    icon: FolderOpen,
    description:
      "Keep reusable files like price lists and brochures in one place.",
  },
  domain: {
    icon: Globe,
    description: "Show client portals and enquiry pages on your own domain.",
  },
};

export default async function StudioSettingsPage({
  searchParams,
}: {
  searchParams: Promise<SearchParamsRecord>;
}) {
  const requestHeaders = await headers();
  const { user, studio } = await getStudioPageContext(
    requestHeaders,
    "settings.manage",
  );
  const params = await searchParams;
  const tab = (
    typeof params.tab === "string" && params.tab in TABS
      ? params.tab
      : DEFAULT_TAB
  ) as Tab;
  const soon = COMING_SOON[tab];

  return (
    <>
      <StudioPageHeader
        title="Settings"
        subtitle="Manage studio services, payments, contract template and your account."
      />
      <LinkTabs
        tabs={(Object.keys(TABS) as Tab[]).map((value) => ({
          label: TABS[value],
          href:
            value === DEFAULT_TAB
              ? "/studio/settings"
              : `/studio/settings?tab=${value}`,
          active: tab === value,
        }))}
      />

      {soon && (
        <StudioCard className="max-w-3xl">
          <EmptyState
            icon={soon.icon}
            title={`${TABS[tab]} is coming soon`}
            description={soon.description}
          />
        </StudioCard>
      )}

      {tab === "services" && <ServicesTab userId={user.id} />}

      {tab === "packages" && (
        <StudioPackagesEditor packages={studio.packages ?? []} />
      )}

      {tab === "payments" && (
        <PaymentInvoiceSettings
          splits={studio.paymentSettings?.splits ?? DEFAULT_SPLIT_TEMPLATE}
          modes={studio.paymentSettings?.modes ?? DEFAULT_PAYMENT_MODES}
          invoice={studio.invoiceSettings ?? DEFAULT_INVOICE_SETTINGS}
          studioName={studio.name}
          quoteDefaults={
            <QuoteSettingsForm settings={getQuoteSettings(studio)} />
          }
        />
      )}

      {tab === "access" && (
        <TeamAccessTab studioId={studio.id} studioName={studio.name} />
      )}

      {tab === "contract" && (
        <ContractTemplateEditor template={studio.contractTemplate ?? null} />
      )}

      {tab === "workspace" && (
        <StudioCard className="max-w-2xl p-6">
          <StudioSettingsForm
            defaults={{
              name: studio.name,
              kind: studio.kind,
              phone: studio.phone,
              city: studio.city,
            }}
          />
        </StudioCard>
      )}
      {tab === "workspace" && (
        <div className="mt-4">
          <NotificationSettings
            defaults={{
              email: studio.notifyOn?.email !== false,
            }}
          />
        </div>
      )}

      {tab === "account" && (
        <AccountTab headers={requestHeaders} params={params} />
      )}

      {tab === "security" && (
        <div className="max-w-2xl space-y-6">
          <StudioCard className="p-6">
            <ChangePasswordForm />
          </StudioCard>
          <StudioCard className="border-destructive/40 p-6">
            <h2 className="font-semibold">Sign out</h2>
            <p className="mt-1 mb-4 text-sm text-muted-foreground">
              End your current session on this device.
            </p>
            <SignOutButton />
          </StudioCard>
        </div>
      )}
    </>
  );
}

async function AccountTab({
  headers,
  params,
}: {
  headers: Headers;
  params: SearchParamsRecord;
}) {
  const account = await getAccountOverview(headers);

  if (!account?.user) return null;

  return (
    <div className="max-w-2xl">
      <AccountForm
        user={account.user}
        pendingEmail={account.pendingEmail}
        initialNotice={getAccountNotice(params)}
      />
    </div>
  );
}

function SettingsSection({
  title,
  description,
  defaultOpen,
  children,
}: {
  title: string;
  description: string;
  defaultOpen?: boolean;
  children: React.ReactNode;
}) {
  return (
    <details
      open={defaultOpen}
      className="group rounded-xl border border-slate-200 bg-white shadow-xs"
    >
      <summary className="flex cursor-pointer list-none items-center justify-between gap-4 px-5 py-4 marker:hidden">
        <span>
          <span className="block font-semibold text-slate-950">{title}</span>
          <span className="mt-0.5 block text-sm text-muted-foreground">
            {description}
          </span>
        </span>
        <ChevronDown className="size-4 shrink-0 text-slate-400 transition-transform group-open:rotate-180" />
      </summary>
      <div className="border-t border-slate-100 px-5 py-4">{children}</div>
    </details>
  );
}

function ChipList({ items }: { items: string[] }) {
  return (
    <div className="flex flex-wrap gap-2">
      {items.map((item) => (
        <span
          key={item}
          className="rounded-full border border-slate-200 bg-slate-50 px-3 py-1 text-sm text-slate-700"
        >
          {item}
        </span>
      ))}
    </div>
  );
}

async function ServicesTab({ userId }: { userId: string }) {
  const services = await getStudioServices(userId);

  return (
    <div className="max-w-5xl space-y-3">
      <StudioServicesEditor {...services} />
      <h3 className="pt-6 text-xs font-semibold uppercase tracking-wider text-slate-500">
        Used inside projects
      </h3>
      <SettingsSection
        title="Crew roles"
        description="Appear as crew sizes on every event in a project's schedule."
      >
        <ChipList items={crewSlotValues.map((slot) => crewSlotLabels[slot])} />
      </SettingsSection>
      <SettingsSection
        title="Other services"
        description="Additional services you can add to an event in the project schedule."
      >
        <ChipList
          items={eventServiceValues.map((value) => eventServiceLabels[value])}
        />
      </SettingsSection>
      <SettingsSection
        title="Deliverables"
        description="Your studio's list of deliverables, used to build packages and fill in new projects."
      >
        <ChipList
          items={deliverableTypeValues.map(
            (value) => deliverableTypeLabels[value],
          )}
        />
      </SettingsSection>
      <p className="text-xs text-muted-foreground">
        These are the standard lists for now. Adding, renaming and reordering
        your own is coming next.
      </p>
    </div>
  );
}

async function TeamAccessTab({
  studioId,
  studioName,
}: {
  studioId: string;
  studioName: string;
}) {
  const members = await studioMemberDal.list(studioId);
  const rows = members
    .filter((member) => !member.isOwner && member.inviteStatus !== "declined")
    .map((member) => ({
      id: member.id,
      name: member.name,
      jobLabel: memberRoleLabels[member.role] ?? member.role,
      phone: member.phone || null,
      email: member.email || null,
      accessLevel: member.accessLevel ?? "none",
      linked: !!member.p4uUserId,
      pendingInvite:
        !!member.inviteStatus && member.inviteStatus !== "accepted",
      fromP4uInvite: !!member.inviteStatus,
    }));
  return (
    <TeamAccessSettings
      rows={rows}
      studioName={studioName}
      origin={env.NEXT_PUBLIC_BASE_URL.replace(/\/$/, "")}
    />
  );
}
