import { headers } from "next/headers";
import { redirect } from "next/navigation";
import { LoginForm } from "@/components/forms/login";
import {
  DEFAULT_AUTH_CALLBACK_URL,
  getRegisterIntent,
  PHOTOGRAPHER_JOIN_PATH,
} from "@/lib/auth-redirect";
import { getSearchParamFirstValue } from "@/lib/search-params";
import { getAuthSession } from "@/server/auth/session";

type RegisterPageProps = {
  searchParams: Promise<Record<string, string | string[] | undefined>>;
};

/**
 * WhatsApp sign-in creates accounts on the fly, so "register" is the same
 * screen as login. Photographers get their own join flow instead.
 */
export default async function RegisterPage({
  searchParams,
}: RegisterPageProps) {
  const intent = getRegisterIntent(
    getSearchParamFirstValue((await searchParams).as),
  );

  if (intent === "photographer") {
    redirect(PHOTOGRAPHER_JOIN_PATH);
  }

  const session = await getAuthSession({ headers: await headers() });

  if (session?.user) {
    redirect(DEFAULT_AUTH_CALLBACK_URL);
  }

  return (
    <div>
      <LoginForm title="Create your account" />
    </div>
  );
}
