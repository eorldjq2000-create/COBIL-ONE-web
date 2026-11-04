import { NextResponse } from 'next/server';
import { adminDb } from '@/lib/firebase-admin';
import { verifyAdmin, createErrorResponse } from '@/lib/auth/verifyAdmin';
import { getHealthSummary } from '@/lib/integrations/healthService';

export const runtime = 'nodejs';
export const dynamic = 'force-dynamic';

export async function GET(req: Request) {
  try {
    const session = await verifyAdmin(req);
    if (!session) {
      return createErrorResponse('AUTH_UNAUTHORIZED', 401);
    }

    const { providers, issueCount } = await getHealthSummary(adminDb);

    return NextResponse.json({
      success: true,
      providers,
      issueCount,
    });
  } catch {
    return createErrorResponse('HEALTH_SUMMARY_FAILED', 500);
  }
}
