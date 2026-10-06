import { NextRequest, NextResponse } from 'next/server';
import { apiError } from '@/lib/apiErrorResponse';
import { verifyUser } from '@/lib/api-auth';
import { getAdminDb } from '@/lib/firebase-admin';
import { logWORMEvent } from '@/lib/audit/wormLogger';
import { hasPermission } from '@/utils/permissions/clientPermissions';
import { FieldValue } from 'firebase-admin/firestore';

export async function POST(req: NextRequest) {
  try {
    const auth = await verifyUser(req);
    if (!auth.userData) return NextResponse.json({ error: 'Unauthorized' }, { status: 401 });
    
    const role = auth.userData.role;
    const canManage = role === 'master' || role === 'admin' || hasPermission(auth.userData as any, 'canManageSettings');
    if (!canManage) {
      return NextResponse.json({ error: 'Forbidden' }, { status: 403 });
    }

    const { period, result, note, findings } = await req.json();
    if (!period || !period.from || !period.to || !result || note === undefined) {
      return NextResponse.json({ error: 'Invalid payload' }, { status: 400 });
    }
    if (result === 'ISSUE_FOUND' && (!findings || findings.length === 0)) {
      return NextResponse.json({ error: 'Findings required when ISSUE_FOUND' }, { status: 400 });
    }
    if (note.length > 500) {
      return NextResponse.json({ error: 'Note too long' }, { status: 400 });
    }

    const db = getAdminDb();
    const cc = auth.userData.company_code;

    const worm = await logWORMEvent({
      company_code: cc,
      operator_uid: auth.uid,
      actionType: 'ACCESS_LOG_REVIEW',
      targetModule: 'access_log',
      targetId: `${period.from}_${period.to}`,
      after_state: { period, result, note, findings },
    });

    await db.collection('Companies').doc(cc).collection('AccessLogReviews').add({
      period,
      result,
      note,
      findings: findings || [],
      worm_log_id: worm.logId,
      reviewer_uid: auth.uid,
      created_at: FieldValue.serverTimestamp()
    });

    return NextResponse.json({ success: true });

  } catch (error: unknown) {
    return apiError(error);
  }
}
