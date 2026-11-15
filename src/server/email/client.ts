import { Resend } from "resend";
import { env } from "@/lib/env";
import { isPhonePlaceholderEmail } from "@/lib/phone";

const resendClient = new Resend(env.RESEND_API_KEY);

type SendPayload = Parameters<typeof resendClient.emails.send>[0];
type SendOptions = Parameters<typeof resendClient.emails.send>[1];
type SendResult = Awaited<ReturnType<typeof resendClient.emails.send>>;
type SkippedResult = { data: null; error: null; headers: null };

/**
 * Thin wrapper over Resend. Phone-only accounts carry an undeliverable
 * placeholder address (see `@/lib/phone`), so sends addressed only to
 * placeholders are skipped here, once, instead of at every call site.
 */
export const resend = {
  emails: {
    async send(
      payload: SendPayload,
      options?: SendOptions,
    ): Promise<SendResult | SkippedResult> {
      const recipients = [payload.to].flat();

      if (recipients.every((recipient) => isPhonePlaceholderEmail(recipient))) {
        return { data: null, error: null, headers: null };
      }

      return resendClient.emails.send(payload, options);
    },
  },
};
