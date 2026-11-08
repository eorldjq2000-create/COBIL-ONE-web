import { NextResponse } from 'next/server';
import { isAuthorizedCron } from '@/lib/cronAuth';
import { getPool } from '@/server/db/pool';

export const dynamic = 'force-dynamic';

export async function GET(request?: Request) {
  const startTime = Date.now();

  try {
    let postgresStatus: 'ok' | 'down' = 'down';
    try {
      const pool = getPool();
      let timeoutId: NodeJS.Timeout | undefined;
      const queryPromise = pool.query('SELECT 1');
      const timeoutPromise = new Promise((_, reject) => {
        timeoutId = setTimeout(() => reject(new Error('timeout')), 2000);
      });
      await Promise.race([queryPromise, timeoutPromise]).finally(() => {
        if (timeoutId) clearTimeout(timeoutId);
      });
      postgresStatus = 'ok';
    } catch {
      postgresStatus = 'down';
    }

    const isHealthy = postgresStatus === 'ok';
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
