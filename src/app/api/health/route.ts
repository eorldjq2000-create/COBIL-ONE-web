import { NextResponse } from 'next/server';
import { getAdminDb } from '@/lib/firebase-admin';

export const dynamic = 'force-dynamic';
export const revalidate = 0;
export const version = '2026.08.18-v1';

export async function GET() {
  const startTime = Date.now();
  try {
    const db = getAdminDb();
    // Test Firestore connection with lightweight ping
    await db.collection('public_config').limit(1).get();

    const latencyMs = Date.now() - startTime;
    const now = new Date();
    const kstTimestamp = new Date(now.getTime() + 9 * 60 * 60 * 1000).toISOString();

    return NextResponse.json(
      {
        status: 'healthy',
        timestamp: kstTimestamp,
        latencyMs,
        services: {
          database: 'connected',
          server: 'up',
        },
      },
      { status: 200 }
    );
  } catch (error: any) {
    const latencyMs = Date.now() - startTime;
    console.error('[Health Check Failed]:', error);
    return NextResponse.json(
      {
        status: 'unhealthy',
        latencyMs,
        error: error.message || 'Database connection error',
      },
      { status: 503 }
    );
  }
}
