import { NextRequest, NextResponse } from 'next/server';
import { z } from 'zod';
import { FieldValue } from 'firebase-admin/firestore';
import { apiError } from '@/lib/apiErrorResponse';
import { verifyUser } from '@/lib/api-auth';
import { getAdminDb } from '@/lib/firebase-admin';
import { checkViewPermission } from '@/utils/permissions/serverPermissions';
import { logAuditAction } from '@/utils/auditLogger';
import {
  getLotPolicy,
  precheckBlockPolicy,
  type LotPolicy,
} from '@/lib/inventory/lotPolicy';

export const dynamic = 'force-dynamic';

const LotPolicyPayloadSchema = z.object({
  policy: z.enum(['WARN', 'BLOCK']),
  warn_pct: z.number().int().min(1).max(100),
  confirm: z.boolean().optional(),
});

export async function GET(req: NextRequest) {
  try {
    const authResult = await verifyUser(req);
    if (authResult.error || !authResult.userData || !authResult.userData.company_code) {
      return NextResponse.json({ error: authResult.error || 'Unauthorized' }, { status: authResult.status || 401 });
    }

    const { uid, userData } = authResult;
    const cc = userData.company_code;
    const db = getAdminDb();

    const canView = await checkViewPermission(uid, cc, 'canViewWarehouse', db, userData);
    if (!canView) {
      return NextResponse.json({ error: '창고 LOT 정책 조회 권한이 없습니다.' }, { status: 403 });
    }

    const config = await getLotPolicy(db, cc);
    return NextResponse.json({ policy: config.policy, warn_pct: config.warn_pct });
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
      return NextResponse.json({ error: '창고 LOT 정책 설정 변경 권한이 없습니다.' }, { status: 403 });
    }

    const rawBody = await req.json().catch(() => ({}));
    const parseResult = LotPolicyPayloadSchema.safeParse(rawBody);
    if (!parseResult.success) {
      return NextResponse.json({
        error: 'Invalid payload: policy must be WARN or BLOCK, warn_pct between 1 and 100',
        details: parseResult.error.format(),
      }, { status: 400 });
    }

    const { policy: newPolicy, warn_pct: newWarnPct, confirm } = parseResult.data;
    const currentConfig = await getLotPolicy(db, cc);

    // BLOCK으로 바꿀 때 confirm 없으면 사전 점검 응답만 주고 쓰기 0
    if (newPolicy === 'BLOCK' && confirm !== true) {
      const precheck = await precheckBlockPolicy(db, cc);
      return NextResponse.json({
        policy: currentConfig.policy,
        warn_pct: currentConfig.warn_pct,
        precheck,
        requires_confirm: true,
      });
    }

    const configRef = db.collection('Companies').doc(cc).collection('config').doc('warehouse');

    await db.runTransaction(async (t: any) => {
      const snap = await t.get(configRef);
      const beforeData = snap.exists ? snap.data() : null;

      t.set(configRef, {
        lot_policy: newPolicy,
        lot_warn_pct: newWarnPct,
        updated_at: FieldValue.serverTimestamp(),
        updated_by: uid,
      }, { merge: true });

      logAuditAction(t, db, {
        company_code: cc,
        branchCode: userData.branch_code || 'HQ',
        uid,
        name: userData.name || userData.user_name || '관리자',
        rank: userData.rank || userData.position_name || '사원',
        module: 'WarehouseConfig',
        action: 'UPDATE',
        documentId: 'warehouse',
        beforeData,
        afterData: { lot_policy: newPolicy, lot_warn_pct: newWarnPct },
      });
    });

    return NextResponse.json({ success: true, policy: newPolicy, warn_pct: newWarnPct });
  } catch (error: any) {
    return apiError(error);
  }
}
