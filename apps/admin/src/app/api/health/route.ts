import { NextResponse } from 'next/server';
import { adminDb } from '@/lib/firebase-admin';

export async function GET() {
  try {
    // Check Firestore connectivity with a minimal query
    await adminDb.collection('Users').limit(1).get();

    return NextResponse.json(
      {
        status: 'ok',
        timestamp: new Date().toISOString(),
        services: {
          firestore: 'healthy',
        },
      },
      { status: 200 }
    );
  } catch (error: any) {
    console.error('Health check failed:', error);
    return NextResponse.json(
      {
        status: 'error',
        timestamp: new Date().toISOString(),
        error: error?.message || 'Service unavailable',
        services: {
          firestore: 'unhealthy',
        },
      },
      { status: 503 }
    );
  }
}
