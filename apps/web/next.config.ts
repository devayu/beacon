import type { NextConfig } from "next";

const nextConfig: NextConfig = {
  devIndicators: false,
  outputFileTracingIncludes: {
    "/*": ["./generated/prisma/*"],
  },
  experimental: {
    authInterrupts: true,
  },
};

export default nextConfig;
