import * as Sentry from '@sentry/nextjs';

const SENTRY_DSN = process.env.NEXT_PUBLIC_SENTRY_DSN;

if (SENTRY_DSN) {
  const envRate = Number(process.env.SENTRY_TRACES_SAMPLE_RATE ?? 0.1);
  Sentry.init({
    dsn: SENTRY_DSN,
    tracesSampleRate: Number.isFinite(envRate) ? envRate : 0.1,
    debug: false,
  });
}
