import { NextResponse } from 'next/server';
import { getAdminDb } from '@/lib/firebase-admin';
import { isAuthorizedCron } from '@/lib/cronAuth';

export const dynamic = 'force-dynamic';

export async function GET(request?: Request) {
  const startTime = Date.now();

  try {
    let firestoreStatus: 'ok' | 'down' = 'ok';
    try {
      const adminDb = getAdminDb();
      await adminDb.collection('system_config').limit(1).get();
      firestoreStatus = 'ok';
    } catch {
      firestoreStatus = 'down';
    }

    const isHealthy = firestoreStatus === 'ok';
    const httpStatus = isHealthy ? 200 : 503;

    const isAuthorized = request ? isAuthorizedCron(request) : false;
    if (!isAuthorized) {
      return NextResponse.json(
        { status: isHealthy ? 'ok' : 'unhealthy' },
        {
          status: httpStatus,
          headers: {
            'Cache-Control': 'no-store, max-age=0',
          },
        }
      );
    }

    const memoryUsage = process.memoryUsage();
    const uptimeSeconds = process.uptime();

    let postgresStatus: 'configured' | 'not_configured' = 'not_configured';
    try {
      postgresStatus = process.env.DATABASE_URL ? 'configured' : 'not_configured';
    } catch {
      postgresStatus = 'not_configured';
    }

    return NextResponse.json(
      {
        status: isHealthy ? 'healthy' : 'unhealthy',
        timestamp: new Date().toISOString(),
        latency_ms: Date.now() - startTime,
        uptime_seconds: Math.round(uptimeSeconds),
        memory: {
          rss_mb: Math.round(memoryUsage.rss / 1024 / 1024),
          heap_used_mb: Math.round(memoryUsage.heapUsed / 1024 / 1024),
        },
        services: {
          runtime: 'ok',
          environment: process.env.NODE_ENV || 'development',
          firestore: firestoreStatus,
          postgres: postgresStatus,
        },
      },
      {
        status: httpStatus,
        headers: {
          'Cache-Control': 'no-store, max-age=0',
        },
      }
    );
  } catch {
    return NextResponse.json(
      { status: 'unhealthy' },
      { status: 503 }
    );
  }
}
