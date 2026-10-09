import { NextRequest, NextResponse } from 'next/server';
import { z } from 'zod';
import { FieldValue } from 'firebase-admin/firestore';
import { apiError } from '@/lib/apiErrorResponse';
import { verifyUser } from '@/lib/api-auth';
import { getAdminDb } from '@/lib/firebase-admin';
import { logAuditAction } from '@/utils/auditLogger';

const PoBlockSchema = z.object({
  blocked: z.boolean(),
  reason: z.string().max(200).optional(),
});

export async function POST(
  req: NextRequest,
  { params }: { params: Promise<{ id: string }> }
) {
  try {
    const authResult = await verifyUser(req);
    if (authResult.error || !authResult.userData || !authResult.userData.company_code) {
      return NextResponse.json({ error: authResult.error || 'Unauthorized' }, { status: authResult.status || 401 });
    }

    const { uid, userData } = authResult;
    const cc = userData.company_code;
    const isMasterOrAdmin = userData.role === 'master' || userData.role === 'admin';
    if (!isMasterOrAdmin) {
      return NextResponse.json({ error: '거래처 발주 차단 설정 권한이 없습니다.' }, { status: 403 });
    }

    const { id: clientId } = await params;
    if (!clientId) {
      return NextResponse.json({ error: '거래처 ID가 필요합니다.' }, { status: 400 });
    }

    const rawBody = await req.json().catch(() => ({}));
    const parseResult = PoBlockSchema.safeParse(rawBody);
    if (!parseResult.success) {
      return NextResponse.json({
        error: '유효하지 않은 요청 데이터입니다. 사유는 최대 200자까지 입력 가능합니다.',
        details: parseResult.error.format(),
      }, { status: 400 });
    }

    const { blocked, reason } = parseResult.data;
    const db = getAdminDb();
    const clientRef = db.collection('Companies').doc(cc).collection('Clients').doc(clientId);

    await db.runTransaction(async (t: any) => {
      const snap = await t.get(clientRef);
      if (!snap.exists) {
        throw Object.assign(new Error('CLIENT_NOT_FOUND'), { status: 404 });
      }
      const beforeData = snap.data();

      const updateData = {
        po_blocked: blocked,
        po_block_reason: blocked ? (reason || null) : null,
        po_blocked_by: uid,
        po_blocked_at: FieldValue.serverTimestamp(),
      };

      t.update(clientRef, updateData);

      logAuditAction(t, db, {
        company_code: cc,
        branchCode: userData.branch_code || 'HQ',
        uid,
        name: userData.name || userData.user_name || '관리자',
        rank: userData.position_name || '사원',
        module: 'ClientManagement',
        action: 'UPDATE',
        documentId: clientId,
        beforeData,
        afterData: updateData,
      });
    });

    return NextResponse.json({
      success: true,
      blocked,
      reason: blocked ? (reason || null) : null,
    });
  } catch (caught: any) {
    if (caught?.status === 404) {
      return NextResponse.json({ error: '거래처를 찾을 수 없습니다.' }, { status: 404 });
    }
    return apiError(caught);
  }
}
