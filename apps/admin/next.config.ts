import type { NextConfig } from "next";
import path from "path";
import { realpathSync } from "node:fs";

const repoRoot = path.resolve(__dirname, '../..');
// Linked installs need explicit roots; normal installs stay inside the repository.
const linkedRoots = Object.fromEntries([
  ['sharedDependencies', path.join(repoRoot, 'node_modules')],
  ['adminDependencies', path.join(__dirname, 'node_modules')],
].flatMap(([name, directory]) => {
  const target = realpathSync(directory);
  return path.relative(repoRoot, target).startsWith('..') ? [[name, { path: target }]] : [];
}));

const nextConfig: NextConfig = {
  turbopack: {
    root: repoRoot,
  },
  experimental: {
    turbopackAdditionalRoots: linkedRoots,
  },
  typescript: {
    ignoreBuildErrors: false,
  },
  serverExternalPackages: ["firebase-admin", "jose", "pg", "@google-cloud/firestore", "jwks-rsa", "jsonwebtoken"],
  images: {
    formats: ['image/avif', 'image/webp'],
    remotePatterns: [
      {
        protocol: 'https',
        hostname: '**.googleusercontent.com',
      },
      {
        protocol: 'https',
        hostname: 'firebasestorage.googleapis.com',
      },
      {
        protocol: 'https',
        hostname: '**.kakaocdn.net',
      },
    ],
  },
  async headers() {
    return [
      {
        source: '/:path*',
        headers: [
          {
            key: 'X-Robots-Tag',
            value: 'noindex, nofollow, noarchive, nosnippet, noimageindex',
          },
          {
            key: 'X-Frame-Options',
            value: 'DENY',
          },
          {
            key: 'X-Content-Type-Options',
            value: 'nosniff',
          },
          {
            key: 'Referrer-Policy',
            value: 'strict-origin-when-cross-origin',
          },
          {
            key: 'Strict-Transport-Security',
            value: 'max-age=63072000; includeSubDomains; preload',
          },
          {
            key: 'Content-Security-Policy-Report-Only',
            value:
              "default-src 'self'; script-src 'self' 'unsafe-inline' 'unsafe-eval'; style-src 'self' 'unsafe-inline'; img-src 'self' data: blob: https:; font-src 'self' data:; connect-src 'self' https://*.googleapis.com https://*.firebaseio.com https://*.cloudfunctions.net wss://*.firebaseio.com; frame-ancestors 'none'; base-uri 'self'; form-action 'self'",
          },
          {
            key: 'Permissions-Policy',
            value: 'camera=(), microphone=(), geolocation=(), payment=()',
          },
        ],
      },
    ];
  },
};

export default nextConfig;
