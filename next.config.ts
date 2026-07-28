import type { NextConfig } from "next";
import withPWAInit from "@ducanh2912/next-pwa";

const withPWA = withPWAInit({
  dest: "public",
  disable: process.env.NODE_ENV === "development",
  register: true,
  skipWaiting: true,
});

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

export default withPWA(nextConfig);
