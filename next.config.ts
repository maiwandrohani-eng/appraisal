import type { NextConfig } from "next";

const nextConfig: NextConfig = {
  // Self-hosting builds a standalone server; Vercel uses its own output format.
  output: process.env.VERCEL ? undefined : "standalone",
  // Allow the sandbox preview proxy origin to fetch /_next/* resources in
  // dev mode (removes the "Cross origin request detected" dev warning).
  allowedDevOrigins: ["*.space-z.ai"],
  /* config options here */
  typescript: {
    ignoreBuildErrors: true,
  },
  reactStrictMode: false,
};

export default nextConfig;
