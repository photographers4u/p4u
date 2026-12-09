import type { Metadata } from "next";
import { AutopayLauncher } from "./autopay-launcher";

export const metadata: Metadata = {
  title: "UPI Autopay",
  robots: { index: false, follow: false },
};

/**
 * Opens Cashfree's UPI Autopay checkout for a session the app started.
 * The mobile app can't run Cashfree's web SDK, so it opens this page.
 */
export default async function AutopayPage({
  searchParams,
}: {
  searchParams: Promise<{ session?: string; mode?: string }>;
}) {
  const { session, mode } = await searchParams;
  const valid =
    typeof session === "string" &&
    /^[A-Za-z0-9._-]{8,512}$/.test(session) &&
    (mode === "sandbox" || mode === "production");

  return (
    <main className="flex min-h-svh items-center justify-center p-6">
      {valid ? (
        <AutopayLauncher sessionId={session} mode={mode} />
      ) : (
        <p className="text-muted-foreground text-sm">
          This payment link is not valid. Go back to the app and try again.
        </p>
      )}
    </main>
  );
}
