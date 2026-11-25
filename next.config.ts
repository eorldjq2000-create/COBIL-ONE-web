import type { NextConfig } from 'next';
import { withSentryConfig } from '@sentry/nextjs';
import { PERMISSIONS_POLICY } from './src/lib/security/permissionsPolicy.mjs';

const nextConfig: NextConfig = {
  output: process.env.COBIL_LOCAL_BUILD === 'true' ? 'standalone' : undefined,
  images: {
    formats: ['image/avif', 'image/webp'],
    remotePatterns: [
      {
        protocol: 'https',
        hostname: 'images.unsplash.com',
      },
      {
        protocol: 'https',
        hostname: '*.r2.dev',
      },
      {
        protocol: 'https',
        hostname: 'assets.cobil.kr',
      },
      {
        protocol: 'https',
        hostname: 'firebasestorage.googleapis.com',
      },
      {
        protocol: 'https',
        hostname: 'lh3.googleusercontent.com',
      },
    ],
  },
  serverExternalPackages: ['better-sqlite3', 'pg', 'pdfjs-dist', 'kordoc'],
  outputFileTracingIncludes: {
    '/api/trade/documents/\\[id\\]/uploaded': ['./node_modules/pdfjs-dist/legacy/build/**/*'],
  },
  experimental: {
    globalNotFound: true,
    optimizePackageImports: ['lucide-react', 'recharts', 'date-fns', 'clsx', 'tailwind-merge'],
  },
  async headers() {
    return [
      {
        source: '/:path*',
        headers: [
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
            value: "default-src 'self'; script-src 'self' 'unsafe-inline' 'unsafe-eval' https://*.googleapis.com https://cdn.portone.io; style-src 'self' 'unsafe-inline'; img-src 'self' data: blob: https:; font-src 'self' data:; connect-src 'self' https://*.googleapis.com https://*.firebaseio.com https://api.portone.io https://*.r2.dev https://*.cloudfunctions.net; frame-src 'self' https://*.portone.io;",
          },
          {
            key: 'Permissions-Policy',
            value: PERMISSIONS_POLICY,
          },
        ],
      },
      {
        source: '/:lang(ko|en)?/(warehouse|finance|hr|sales|scm|settings|production|dashboard)/:path*',
        headers: [
          {
            key: 'X-Robots-Tag',
            value: 'noindex, nofollow, noarchive, nosnippet',
          },
        ],
      },
      {
        source: '/api/:path*',
        headers: [
          {
            key: 'X-Robots-Tag',
            value: 'noindex, nofollow, noarchive',
          },
        ],
      },
    ];
  },
};

export default withSentryConfig(nextConfig, {
  silent: true,
});
