import "server-only";

import { type Logger, SeverityNumber } from "@opentelemetry/api-logs";
import { OTLPLogExporter } from "@opentelemetry/exporter-logs-otlp-http";
import { resourceFromAttributes } from "@opentelemetry/resources";
import {
  BatchLogRecordProcessor,
  LoggerProvider,
} from "@opentelemetry/sdk-logs";

/**
 * PostHog log capture (OpenTelemetry OTLP). Only lines emitted through
 * `postHogLog` are exported; the app's own console / logger output is not.
 * Do not pass secrets, request bodies or user data as attributes.
 */

type PostHogLogState = {
  provider: LoggerProvider | null;
  logger: Logger | null;
  initialised: boolean;
};

// Next bundles instrumentation and route code separately, so keep one provider
// per process on globalThis (also survives dev hot reloads).
const globalState = globalThis as typeof globalThis & {
  __postHogLogs?: PostHogLogState;
};

function getState(): PostHogLogState {
  if (globalState.__postHogLogs) return globalState.__postHogLogs;

  const state: PostHogLogState = {
    provider: null,
    logger: null,
    initialised: true,
  };
  globalState.__postHogLogs = state;

  const token = process.env.NEXT_PUBLIC_POSTHOG_PROJECT_TOKEN?.trim();
  const host = process.env.NEXT_PUBLIC_POSTHOG_HOST?.trim().replace(/\/+$/, "");

  if (!token || !host) {
    if (process.env.NODE_ENV !== "production") {
      const missing = !token
        ? "NEXT_PUBLIC_POSTHOG_PROJECT_TOKEN"
        : "NEXT_PUBLIC_POSTHOG_HOST";
      console.warn(
        `${missing} variable required by PostHog is missing or un-configured, this causes events to be silently missed. This error stops appearing once ${missing} is configured`,
      );
    }
    return state;
  }

  try {
    state.provider = new LoggerProvider({
      resource: resourceFromAttributes({
        "service.name": "p4u",
        "deployment.environment": process.env.NODE_ENV ?? "development",
      }),
      processors: [
        new BatchLogRecordProcessor(
          new OTLPLogExporter({
            url: `${host}/i/v1/logs`,
            headers: {
              Authorization: `Bearer ${token}`,
              "Content-Type": "application/json",
            },
            timeoutMillis: 5000,
          }),
        ),
      ],
    });
    // Take the logger from our own provider, not the global `logs` API.
    state.logger = state.provider.getLogger("p4u-posthog");
  } catch (error) {
    console.warn("[posthog-logs] setup failed", error);
  }
  return state;
}

type Level = "info" | "warn" | "error";

const SEVERITY: Record<Level, SeverityNumber> = {
  info: SeverityNumber.INFO,
  warn: SeverityNumber.WARN,
  error: SeverityNumber.ERROR,
};

/** Queues a log line for PostHog and returns immediately; never throws. */
export function postHogLog(
  level: Level,
  body: string,
  attributes: Record<string, string | number | boolean> = {},
) {
  try {
    getState().logger?.emit({
      body,
      severityNumber: SEVERITY[level],
      severityText: level.toUpperCase(),
      attributes,
    });
  } catch {
    // Logging must never affect the app's own work.
  }
}

/** Flushes queued lines with a bounded wait. Call at shutdown only. */
export async function shutdownPostHogLogs(timeoutMs = 3000) {
  const provider = globalState.__postHogLogs?.provider;
  if (!provider) return;
  try {
    await Promise.race([
      provider.shutdown(),
      new Promise<void>((resolve) => setTimeout(resolve, timeoutMs)),
    ]);
  } catch {
    // Best effort.
  }
}
