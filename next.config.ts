import type { NextConfig } from "next";

const nextConfig: NextConfig = {
  typescript: {
    ignoreBuildErrors: true,
  },
  serverExternalPackages: ["firebase-admin", "jwks-rsa", "jose", "googleapis"],
};

export default nextConfig;
