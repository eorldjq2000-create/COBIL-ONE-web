import { NextRequest, NextResponse } from 'next/server';
import { adminDb } from '@/lib/firebase-admin';
import { FieldValue } from 'firebase-admin/firestore';
import { verifyAdmin, createErrorResponse, logAuditEvent } from '@/lib/auth/verifyAdmin';
import { checkRateLimit } from '@/lib/rateLimit';
import {
  restoreDrillSchema,
  getKstQuarter,
  isDrillWarningNeeded,
} from '@/lib/restoreDrillUtils';

export const dynamic = 'force-dynamic';

export async function GET(req: NextRequest) {
  try {
    await verifyAdmin(req);

    const now = new Date();
    const currentQuarter = getKstQuarter(now);

    const drillsSnap = await adminDb
      .collection('RestoreDrills')
      .orderBy('performed_at', 'desc')
      .get()
      .catch(async () => {
        return await adminDb.collection('RestoreDrills').get();
      });

    const drills = drillsSnap.docs.map((doc) => {
      const d = doc.data();
      let performed_at: string | null = null;
      if (d.performed_at) {
        if (typeof d.performed_at.toDate === 'function') performed_at = d.performed_at.toDate().toISOString();
        else if (d.performed_at instanceof Date) performed_at = d.performed_at.toISOString();
        else performed_at = new Date(d.performed_at).toISOString();
      }

      return {
        id: doc.id,
        quarter: d.quarter || '',
        performed_at,
        performed_by: d.performed_by || '',
        scope: d.scope || '',
        target_project: d.target_project || '',
        duration_min: typeof d.duration_min === 'number' ? d.duration_min : 0,
        result: d.result || 'OK',
        notes: d.notes || '',
        evidence_url: d.evidence_url || null,
      };
    });

    drills.sort((a, b) => {
      const ta = a.performed_at ? new Date(a.performed_at).getTime() : 0;
      const tb = b.performed_at ? new Date(b.performed_at).getTime() : 0;
      return tb - ta;
    });

    const currentQuarterDrillsCount = drills.filter((d) => d.quarter === currentQuarter).length;
    const { warning, daysLeft } = isDrillWarningNeeded(currentQuarterDrillsCount, currentQuarter, now);

    // 30-day backup history from CronRuns
    const thirtyDaysAgo = new Date(now.getTime() - 30 * 24 * 60 * 60 * 1000);
    const backupRunsSnap = await adminDb
      .collection('CronRuns')
      .doc('firestore-backup')
      .collection('runs')
      .where('started_at', '>=', thirtyDaysAgo)
      .get()
      .catch(async () => {
        return await adminDb
          .collection('CronRuns')
          .doc('firestore-backup')
          .collection('runs')
          .limit(50)
          .get()
          .catch(() => ({ docs: [] }));
      });

    const backups = backupRunsSnap.docs.map((doc) => {
      const d = doc.data();
      let started_at: string | null = null;
      if (d.started_at) {
        if (typeof d.started_at.toDate === 'function') started_at = d.started_at.toDate().toISOString();
        else if (d.started_at instanceof Date) started_at = d.started_at.toISOString();
        else started_at = new Date(d.started_at).toISOString();
      }
      return {
        id: doc.id,
        started_at,
        ok: d.ok === true,
        ms: typeof d.ms === 'number' ? d.ms : null,
        meta: d.meta || null,
      };
    });

    return NextResponse.json({
      success: true,
      drills,
      backups,
      current_quarter: currentQuarter,
      warning,
      days_left: daysLeft,
      current_quarter_completed: currentQuarterDrillsCount > 0,
    });
  } catch (error: any) {
    const status = error?.status || 401;
    return createErrorResponse('RESTORE_DRILLS_FETCH_FAILED', status);
  }
}

export async function POST(req: NextRequest) {
  try {
    const adminSession = await verifyAdmin(req);

    const rateLimitRes = await checkRateLimit(`restore_drill_${adminSession.uid}`, 5, 60);
    if (!rateLimitRes.success) {
      return createErrorResponse('RATE_LIMIT_EXCEEDED', 429);
    }

    const rawBody = await req.json().catch(() => ({}));
    const parseRes = restoreDrillSchema.safeParse(rawBody);

    if (!parseRes.success) {
      return createErrorResponse('INVALID_REQUEST_PAYLOAD', 400);
    }

    const data = parseRes.data;

    const docRef = await adminDb.collection('RestoreDrills').add({
      quarter: data.quarter,
      performed_at: FieldValue.serverTimestamp(),
      performed_by: adminSession.email || adminSession.uid,
      scope: data.scope,
      target_project: data.target_project,
      duration_min: data.duration_min,
      result: data.result,
      notes: data.notes,
      evidence_url: data.evidence_url || null,
    });

    await logAuditEvent('CREATE_RESTORE_DRILL', adminSession, {
      drillId: docRef.id,
      quarter: data.quarter,
      result: data.result,
      target_project: data.target_project,
      duration_min: data.duration_min,
    });

    return NextResponse.json({
      success: true,
      id: docRef.id,
      message: '복구 연습 기록이 저장되었습니다.',
    });
  } catch (error: any) {
    const status = error?.status || 400;
    return createErrorResponse('RESTORE_DRILL_CREATE_FAILED', status);
  }
}
