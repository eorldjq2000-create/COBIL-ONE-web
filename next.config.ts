import type { NextConfig } from "next";

const nextConfig: NextConfig = {
  typescript: {
    ignoreBuildErrors: false,
  },
  serverExternalPackages: ["firebase-admin", "jwks-rsa", "jose", "googleapis", "better-sqlite3"],
  images: {
    remotePatterns: [
      {
        protocol: 'https',
        hostname: 'pub-c0ea6c312c9d4e518561e63f0d97b78b.r2.dev',
      },
    ],
  },
};

export default nextConfig;
