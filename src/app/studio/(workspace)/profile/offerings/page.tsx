import { redirect } from "next/navigation";

/** Offerings moved to Settings -> Services; kept so old links still work. */
export default function OfferingsRedirect() {
  redirect("/studio/settings?tab=services");
}
