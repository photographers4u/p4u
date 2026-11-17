import { redirect } from "next/navigation";

/**
 * Post-login hub for clients. Photographers are sent to P4U Studio by
 * src/proxy.ts before this renders.
 */
export default function DashboardIndexPage() {
  redirect("/dashboard/bookmarks");
}
