import type { NextConfig } from "next";

const nextConfig: NextConfig = {
  typescript: {
    ignoreBuildErrors: false,
  },
  serverExternalPackages: ["firebase-admin", "jwks-rsa", "jose", "googleapis"],
};

export default nextConfig;
