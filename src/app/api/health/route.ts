import { NextResponse } from 'next/server';

export const dynamic = 'force-dynamic';

export async function GET() {
  const startTime = Date.now();

  try {
    const memoryUsage = process.memoryUsage();
    const uptimeSeconds = process.uptime();

    return NextResponse.json(
      {
        status: 'healthy',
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
        },
      },
      {
        status: 200,
        headers: {
          'Cache-Control': 'no-store, max-age=0',
        },
      }
    );
  } catch (error: any) {
    return NextResponse.json(
      {
        status: 'unhealthy',
        error: error.message,
        timestamp: new Date().toISOString(),
      },
      { status: 503 }
    );
  }
}
