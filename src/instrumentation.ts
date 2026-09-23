import { pickSentryConfig } from '@/lib/observability/sentryRuntime';

export async function register() {
  const target = pickSentryConfig(process.env.NEXT_RUNTIME);

  if (target === 'server') {
    await import('../sentry.server.config');
  } else if (target === 'edge') {
    try {
      await import('../sentry.edge.config');
    } catch {
      // sentry.edge.config.ts 가 없으면 edge 는 아무것도 안 한다
    }
  }
}
