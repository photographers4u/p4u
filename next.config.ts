import type { NextConfig } from "next";

// Proxy PostHog to the region in NEXT_PUBLIC_POSTHOG_HOST: us.i.posthog.com or eu.i.posthog.com
const posthogApiHost = new URL(
  process.env.NEXT_PUBLIC_POSTHOG_HOST || "https://us.i.posthog.com",
).hostname;
const posthogAssetHost = posthogApiHost.replace(
  ".i.posthog.com",
  "-assets.i.posthog.com",
);

const nextConfig: NextConfig = {
  /* config options here */
  reactCompiler: false,
  async rewrites() {
    return [
      {
        source: "/ingest/static/:path*",
        destination: `https://${posthogAssetHost}/static/:path*`,
      },
      {
        source: "/ingest/array/:path*",
        destination: `https://${posthogAssetHost}/array/:path*`,
      },
      {
        source: "/ingest/:path*",
        destination: `https://${posthogApiHost}/:path*`,
      },
    ];
  },
  // Required to support PostHog trailing slash API requests
  skipTrailingSlashRedirect: true,
  images: {
    unoptimized: true,
  },
  async redirects() {
    // The photographer directory now lives on the home page. Query params
    // (search, city, speciality, sort…) are carried over automatically.
    return [
      { source: "/photographers", destination: "/", permanent: true },
      // Old photographer dashboard pages, now in P4U Studio. Kept so links in
      // past emails and notifications still work; query params carry over.
      {
        source: "/dashboard/overview",
        destination: "/studio/profile/insights",
        permanent: true,
      },
      {
        source: "/dashboard/offerings",
        destination: "/studio/settings?tab=services",
        permanent: true,
      },
      {
        source: "/dashboard/images",
        destination: "/studio/profile/portfolio",
        permanent: true,
      },
      {
        source: "/dashboard/portfolio",
        destination: "/studio/profile",
        permanent: true,
      },
    ];
  },
};

export default nextConfig;
