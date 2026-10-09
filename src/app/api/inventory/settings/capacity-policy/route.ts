import { NextRequest, NextResponse } from 'next/server';
import { z } from 'zod';
import { FieldValue } from 'firebase-admin/firestore';
import { apiError } from '@/lib/apiErrorResponse';
import { verifyUser } from '@/lib/api-auth';
import { getAdminDb } from '@/lib/firebase-admin';
import { logAuditAction } from '@/utils/auditLogger';
import { getCapacityPolicy, type CapacityPolicy } from '@/lib/inventory/capacityPolicy';

const CapacityPolicyPayloadSchema = z.object({
  policy: z.enum(['WARN', 'BLOCK']),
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

    const policy = await getCapacityPolicy(db, cc);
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
      return NextResponse.json({ error: '창고 용량 정책 설정 변경 권한이 없습니다.' }, { status: 403 });
    }

    const rawBody = await req.json().catch(() => ({}));
    const parseResult = CapacityPolicyPayloadSchema.safeParse(rawBody);
    if (!parseResult.success) {
      return NextResponse.json({
        error: 'Invalid payload: policy must be WARN or BLOCK',
        details: parseResult.error.format(),
      }, { status: 400 });
    }

    const newPolicy: CapacityPolicy = parseResult.data.policy;
    const configRef = db.collection('Companies').doc(cc).collection('config').doc('warehouse');

    await db.runTransaction(async (t: any) => {
      const snap = await t.get(configRef);
      const beforeData = snap.exists ? snap.data() : null;

      t.set(configRef, {
        capacity_policy: newPolicy,
        updated_at: FieldValue.serverTimestamp(),
        updated_by: uid,
      }, { merge: true });

      logAuditAction(t, db, {
        company_code: cc,
        branchCode: userData.branch_code || 'HQ',
        uid,
        name: userData.name || userData.user_name || '관리자',
        rank: userData.position_name || '사원',
        module: 'WarehouseConfig',
        action: 'UPDATE',
        documentId: 'warehouse',
        beforeData,
        afterData: { capacity_policy: newPolicy },
      });
    });

    return NextResponse.json({ success: true, policy: newPolicy });
  } catch (error: any) {
    return apiError(error);
  }
}
