import { NextResponse } from 'next/server';
import { getAdminDb } from '@/lib/firebase-admin';

export const dynamic = 'force-dynamic';
export const revalidate = 0;
export const version = '2026.08.20-v2';

export async function GET() {
  const startTime = Date.now();
  const services: Record<string, string> = {
    server: 'up',
  };

  let isHealthy = true;
  const errors: string[] = [];

  // 1. Firestore Database Health Check
  try {
    const db = getAdminDb();
    await db.collection('public_config').limit(1).get();
    services.database = 'connected';
  } catch (dbError: any) {
    isHealthy = false;
    services.database = 'disconnected';
    errors.push(`Database: ${dbError.message || 'Firestore connection failure'}`);
  }

  // 2. Upstash Redis Health Check (with in-memory fallback observation)
  const redisUrl = process.env.UPSTASH_REDIS_REST_URL;
  const redisToken = process.env.UPSTASH_REDIS_REST_TOKEN;

  if (redisUrl && redisToken) {
    try {
      const redisRes = await fetch(`${redisUrl}/ping`, {
        headers: { Authorization: `Bearer ${redisToken}` },
        signal: AbortSignal.timeout(3000),
      });
      if (redisRes.ok) {
        services.redis = 'connected';
      } else {
        services.redis = 'fallback_in_memory';
      }
    } catch {
      services.redis = 'fallback_in_memory';
    }
  } else {
    services.redis = 'fallback_in_memory';
  }

  // 3. Cloudflare R2 Storage Health Check
  const r2Account = process.env.R2_ACCOUNT_ID;
  const r2Key = process.env.R2_ACCESS_KEY_ID;
  const r2Secret = process.env.R2_SECRET_ACCESS_KEY;

  if (r2Account && r2Key && r2Secret) {
    services.storage = 'configured';
  } else {
    services.storage = 'unconfigured';
  }

  const latencyMs = Date.now() - startTime;
  const now = new Date();
  const kstTimestamp = new Date(now.getTime() + 9 * 60 * 60 * 1000).toISOString();

  const responseBody = {
    status: isHealthy ? 'healthy' : 'degraded',
    version,
    timestamp: kstTimestamp,
    latencyMs,
    services,
    ...(errors.length > 0 ? { errors } : {}),
  };

  return NextResponse.json(responseBody, { status: isHealthy ? 200 : 503 });
}
