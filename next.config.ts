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
    return [{ source: "/photographers", destination: "/", permanent: true }];
  },
};

export default nextConfig;
