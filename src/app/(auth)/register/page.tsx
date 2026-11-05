import { headers } from "next/headers";
import { redirect } from "next/navigation";
import { RegisterForm } from "@/components/forms/register";
import { getRegisterCallbackUrl, getRegisterIntent } from "@/lib/auth-redirect";
import { getSearchParamFirstValue } from "@/lib/search-params";
import { getAuthSession } from "@/server/auth/session";

type RegisterPageProps = {
  searchParams: Promise<Record<string, string | string[] | undefined>>;
};

export default async function RegisterPage({
  searchParams,
}: RegisterPageProps) {
  const intent = getRegisterIntent(
    getSearchParamFirstValue((await searchParams).as),
  );
  const session = await getAuthSession({ headers: await headers() });

  if (session?.user) {
    redirect(getRegisterCallbackUrl(intent));
  }

  return (
    <div>
      <RegisterForm initialIntent={intent} />
    </div>
  );
}
