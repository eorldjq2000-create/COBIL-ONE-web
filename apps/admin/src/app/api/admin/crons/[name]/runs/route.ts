import { NextRequest, NextResponse } from 'next/server';
import { adminDb } from '@/lib/firebase-admin';
import { verifyAdmin, createErrorResponse } from '@/lib/auth/verifyAdmin';

export const dynamic = 'force-dynamic';

export async function GET(
  req: NextRequest,
  { params }: { params: Promise<{ name: string }> }
) {
  try {
    await verifyAdmin(req);
    const { name } = await params;

    if (!name) {
      return createErrorResponse('INVALID_CRON_NAME', 400);
    }

    const { searchParams } = new URL(req.url);
    const rawLimit = parseInt(searchParams.get('limit') || '50', 10);
    const limit = Math.min(Math.max(isNaN(rawLimit) ? 50 : rawLimit, 1), 100);

    const runsSnap = await adminDb
      .collection('CronRuns')
      .doc(name)
      .collection('runs')
      .orderBy('started_at', 'desc')
      .limit(limit)
      .get()
      .catch(async () => {
        // Fallback without orderBy in case index is not built yet
        return await adminDb
          .collection('CronRuns')
          .doc(name)
          .collection('runs')
          .limit(limit)
          .get();
      });

    const runs = runsSnap.docs.map((doc) => {
      const d = doc.data();
      let started_at: string | null = null;
      if (d.started_at) {
        if (typeof d.started_at.toDate === 'function') started_at = d.started_at.toDate().toISOString();
        else if (d.started_at instanceof Date) started_at = d.started_at.toISOString();
        else started_at = new Date(d.started_at).toISOString();
      }

      let ended_at: string | null = null;
      if (d.ended_at) {
        if (typeof d.ended_at.toDate === 'function') ended_at = d.ended_at.toDate().toISOString();
        else if (d.ended_at instanceof Date) ended_at = d.ended_at.toISOString();
        else ended_at = new Date(d.ended_at).toISOString();
      }

      return {
        id: doc.id,
        name: d.name || name,
        started_at,
        ended_at,
        ms: typeof d.ms === 'number' ? d.ms : null,
        ok: d.ok === true,
        code: d.code ?? null,
        processed: typeof d.processed === 'number' ? d.processed : null,
        meta: d.meta ?? null,
      };
    });

    // In case fallback was used, ensure sorted in memory
    runs.sort((a, b) => {
      const ta = a.started_at ? new Date(a.started_at).getTime() : 0;
      const tb = b.started_at ? new Date(b.started_at).getTime() : 0;
      return tb - ta;
    });

    return NextResponse.json({ success: true, name, runs });
  } catch (error: any) {
    const status = error?.status || 401;
    return createErrorResponse('CRON_RUNS_FETCH_FAILED', status);
  }
}
