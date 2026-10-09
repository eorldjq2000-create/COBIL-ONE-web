import { NextRequest, NextResponse } from 'next/server';
import { z } from 'zod';
import { FieldValue } from 'firebase-admin/firestore';
import { apiError } from '@/lib/apiErrorResponse';
import { verifyUser } from '@/lib/api-auth';
import { getAdminDb } from '@/lib/firebase-admin';
import { logAuditAction } from '@/utils/auditLogger';
import { getSqmPoPolicy, type SqmPoPolicy } from '@/lib/scm/procurementPolicy';

const ProcurementPolicyPayloadSchema = z.object({
  policy: z.enum(['WARN', 'APPROVAL', 'BLOCK']),
});

export async function GET(req: NextRequest) {
  try {
    const authResult = await verifyUser(req);
    if (authResult.error || !authResult.userData || !authResult.userData.company_code) {
      return NextResponse.json({ error: authResult.error || 'Unauthorized' }, { status: authResult.status || 401 });
    }

    const { userData } = authResult;
    const cc = userData.company_code;
    const db = getAdminDb();

    const policy = await getSqmPoPolicy(db, cc);
    return NextResponse.json({ policy });
  } catch (error: any) {
    return apiError(error);
  }
}

export async function PUT(req: NextRequest) {
  try {
    const authResult = await verifyUser(req);
    if (authResult.error || !authResult.userData || !authResult.userData.company_code) {
      return NextResponse.json({ error: authResult.error || 'Unauthorized' }, { status: authResult.status || 401 });
    }

    const { uid, userData } = authResult;
    const cc = userData.company_code;
    const db = getAdminDb();

    const isMasterOrAdmin = userData.role === 'master' || userData.role === 'admin';
    if (!isMasterOrAdmin) {
      return NextResponse.json({ error: '구매 정책 설정 변경 권한이 없습니다.' }, { status: 403 });
    }

    const rawBody = await req.json().catch(() => ({}));
    const parseResult = ProcurementPolicyPayloadSchema.safeParse(rawBody);
    if (!parseResult.success) {
      return NextResponse.json({
        error: 'Invalid payload: policy must be WARN, APPROVAL, or BLOCK',
        details: parseResult.error.format(),
      }, { status: 400 });
    }

    const newPolicy: SqmPoPolicy = parseResult.data.policy;
    const configRef = db.collection('Companies').doc(cc).collection('config').doc('procurement');

    await db.runTransaction(async (t: any) => {
      const snap = await t.get(configRef);
      const beforeData = snap.exists ? snap.data() : null;

      t.set(configRef, {
        sqm_po_policy: newPolicy,
        updated_at: FieldValue.serverTimestamp(),
        updated_by: uid,
      }, { merge: true });

      logAuditAction(t, db, {
        company_code: cc,
        branchCode: userData.branch_code || 'HQ',
        uid,
        name: userData.name || userData.user_name || '관리자',
        rank: userData.position_name || '사원',
        module: 'ProcurementConfig',
        action: 'UPDATE',
        documentId: 'procurement',
        beforeData,
        afterData: { sqm_po_policy: newPolicy },
      });
    });

    return NextResponse.json({ success: true, policy: newPolicy });
  } catch (error: any) {
    return apiError(error);
  }
}
