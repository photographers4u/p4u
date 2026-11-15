import { redirect } from "next/navigation";

/** Moved to P4U Studio; kept so old links, emails and notifications work. */
export default function LegacyRedirect() {
  redirect("/studio/settings?tab=services");
}
