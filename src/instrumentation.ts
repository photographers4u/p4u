export async function register() {
  // PostHog log capture is Node-only; the edge runtime gets no exporter.
  if (process.env.NEXT_RUNTIME !== "nodejs") return;

  const { postHogLog, shutdownPostHogLogs } = await import(
    "@/lib/posthog-logs"
  );

  postHogLog("info", "p4u server started", {
    node_env: process.env.NODE_ENV ?? "development",
  });

  // Emit and move on; only flush when the process is asked to stop.
  for (const signal of ["SIGTERM", "SIGINT"] as const) {
    process.once(signal, () => {
      void shutdownPostHogLogs();
    });
  }
}
