import type { NextConfig } from "next";

const nextConfig: NextConfig = {
  /* config options here */
  reactCompiler: false,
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
