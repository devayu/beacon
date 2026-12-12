import path from "node:path";
import type { NextConfig } from "next";

const nextConfig: NextConfig = {
  devIndicators: false,
  // Prisma resolves its native engine relative to the generated client.
  // Keep the workspace module intact in Vercel functions.
  serverExternalPackages: ["@beacon/db"],
  outputFileTracingRoot: path.resolve(__dirname, "../.."),
  outputFileTracingIncludes: {
    "/*": ["../../packages/db/generated/prisma/libquery_engine-*.node"],
  },
  experimental: {
    authInterrupts: true,
  },
};

export default nextConfig;
