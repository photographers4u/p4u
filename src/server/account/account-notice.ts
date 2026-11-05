import { getEmailChangeErrorMessage } from "@/server/account/email-change";

export type AccountNotice = {
  message: string;
  tone: "error" | "info" | "success";
};

function getFirstValue(value: string | string[] | undefined) {
  return Array.isArray(value) ? value[0] : value;
}

export function getAccountNotice(
  params: Record<string, string | string[] | undefined>,
): AccountNotice | null {
  const emailChangeError = getEmailChangeErrorMessage(
    getFirstValue(params.emailChangeError),
  );

  if (emailChangeError) {
    return {
      message: emailChangeError,
      tone: "error",
    };
  }

  if (getFirstValue(params.emailChanged) === "1") {
    return {
      message:
        getFirstValue(params.verificationEmailSent) === "1"
          ? "Your email was changed and we sent a verification link to the new address."
          : "Your email was changed, but we couldn't send the verification email automatically. Use the resend button below.",
      tone:
        getFirstValue(params.verificationEmailSent) === "1"
          ? "success"
          : "info",
    };
  }

  return null;
}
