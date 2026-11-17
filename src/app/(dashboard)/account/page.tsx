import { headers } from "next/headers";
import { redirect } from "next/navigation";
import { AccountForm } from "@/components/forms/account/index";
import PageHeader from "@/components/page-header";
import { getAccountNotice } from "@/server/account/account-notice";
import { getAccountOverview } from "@/server/services/account";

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
