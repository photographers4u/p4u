import { env } from "@/lib/env";
import { resend } from "../client";
import { EmailSendError } from "../errors";
import StudioUpdateTemplate, {
  type StudioUpdateProps,
} from "../templates/studio/studio-update";

const FROM = `${env.EMAIL_FROM_NAME} <${env.EMAIL_FROM_ADDRESS}>`;

export type StudioEmail = StudioUpdateProps & { subject: string };

/** Sends a Studio notification email (see templates/studio/studio-update). */
export async function sendStudioUpdate(
  to: string,
  { subject, ...props }: StudioEmail,
) {
  const { data, error } = await resend.emails.send({
    from: FROM,
    to,
    subject,
    react: StudioUpdateTemplate(props),
  });

  if (error) throw new EmailSendError("studio-update", to, error);
  return data;
}
