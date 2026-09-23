/**
 * Runtime environment detection for Sentry configuration loading.
 * Next.js sets process.env.NEXT_RUNTIME to 'nodejs' or 'edge'.
 */
export function pickSentryConfig(runtime: string | undefined): 'server' | 'edge' | null {
  if (runtime === 'nodejs') {
    return 'server';
  }
  if (runtime === 'edge') {
    return 'edge';
  }
  return null;
}
