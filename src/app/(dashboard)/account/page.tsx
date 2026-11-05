import { headers } from "next/headers";
import { redirect } from "next/navigation";
import { AccountForm } from "@/components/forms/account/index";
import PageHeader from "@/components/page-header";
import { getAccountNotice } from "@/server/account/account-notice";
import { getAccountOverview } from "@/server/services/account";
import { isPhotographerAccount } from "@/server/services/studio";

type AccountPageProps = {
  searchParams: Promise<Record<string, string | string[] | undefined>>;
};

export default async function AccountPage({ searchParams }: AccountPageProps) {
  const requestHeaders = await headers();
  const params = await searchParams;
  const account = await getAccountOverview(requestHeaders);

  if (!account?.user) {
    redirect("/login");
  }

  // Photographers manage their account inside P4U Studio. Query params
  // (e.g. the email-change confirmation result) carry over.
  if (await isPhotographerAccount(account.user.id)) {
    const query = new URLSearchParams({ tab: "account" });
    for (const [key, value] of Object.entries(params)) {
      if (typeof value === "string") query.set(key, value);
    }
    redirect(`/studio/settings?${query}`);
  }

  return (
    <div>
      <PageHeader
        title="Account"
        subtitle="Manage your profile details and email verification settings."
      />
      <AccountForm
        user={account.user}
        pendingEmail={account.pendingEmail}
        initialNotice={getAccountNotice(params)}
      />
    </div>
  );
}
