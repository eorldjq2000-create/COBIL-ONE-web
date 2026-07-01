import type { NextConfig } from "next";

const nextConfig: NextConfig = {
  typescript: {
    ignoreBuildErrors: true,
  },
  // @ts-expect-error - NextConfig type might not include eslint but it works
  eslint: {
    ignoreDuringBuilds: true,
  },
};

export default nextConfig;
