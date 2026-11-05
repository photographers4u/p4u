import type { Metadata } from "next";
import { headers } from "next/headers";
import { AccountForm } from "@/components/forms/account/index";
import { ChangePasswordForm } from "@/components/forms/change-password";
import { SignOutButton } from "@/components/sign-out-button";
import { StudioSettingsForm } from "@/components/studio/studio-onboarding-form";
import {
  LinkTabs,
  StudioCard,
  StudioPageHeader,
} from "@/components/studio/studio-ui";
import type { SearchParamsRecord } from "@/lib/search-params";
import { getAccountNotice } from "@/server/account/account-notice";
import { getAccountOverview } from "@/server/services/account";
import { getStudioPageContext } from "@/server/services/studio";

export const metadata: Metadata = { title: "Settings" };

const TABS = {
  workspace: "Workspace",
  account: "Account",
  security: "Security",
} as const;
type Tab = keyof typeof TABS;

export default async function StudioSettingsPage({
  searchParams,
}: {
  searchParams: Promise<SearchParamsRecord>;
}) {
  const requestHeaders = await headers();
  const { studio } = await getStudioPageContext(requestHeaders);
  const params = await searchParams;
  const tab = (
    typeof params.tab === "string" && params.tab in TABS
      ? params.tab
      : "workspace"
  ) as Tab;

  return (
    <>
      <StudioPageHeader
        title="Settings"
        subtitle="Your workspace, login details and security in one place."
      />
      <LinkTabs
        tabs={(Object.keys(TABS) as Tab[]).map((value) => ({
          label: TABS[value],
          href:
            value === "workspace"
              ? "/studio/settings"
              : `/studio/settings?tab=${value}`,
          active: tab === value,
        }))}
      />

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
