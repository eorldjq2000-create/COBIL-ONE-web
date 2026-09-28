import { NextRequest, NextResponse } from 'next/server';
import { z } from 'zod';
import { FieldValue } from 'firebase-admin/firestore';
import { apiError } from '@/lib/apiErrorResponse';
import { verifyUser } from '@/lib/api-auth';
import { getAdminDb } from '@/lib/firebase-admin';
import { checkWritePermission } from '@/utils/permissions';
import { checkViewPermission } from '@/utils/permissions/serverPermissions';
import { logAuditAction } from '@/utils/auditLogger';
import { getPostingMode, type PostingMode } from '@/lib/finance/postingMode';

const PostingModePayloadSchema = z.object({
  mode: z.enum(['IMMEDIATE', 'IMPORTANT_ONLY', 'ALL']),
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
    const canView = (userData.role === 'master' || userData.role === 'admin') ||
      (await checkViewPermission(uid, cc, 'canViewFinance', db, userData));
    if (!canView) {
      return NextResponse.json({ error: '재무 조회 권한이 없습니다.' }, { status: 403 });
    }

    const mode = await getPostingMode(db, cc);
    return NextResponse.json({ mode });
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
    const canWrite = isMasterOrAdmin || (await checkWritePermission(uid, cc, 'canWriteFinance', db));
    if (!canWrite) {
      return NextResponse.json({ error: '전표 반영 설정 변경 권한이 없습니다.' }, { status: 403 });
    }

    const rawBody = await req.json().catch(() => ({}));
    const parseResult = PostingModePayloadSchema.safeParse(rawBody);
    if (!parseResult.success) {
      return NextResponse.json({ error: 'Invalid payload: mode must be IMMEDIATE, IMPORTANT_ONLY, or ALL', details: parseResult.error.format() }, { status: 400 });
    }

    const newMode: PostingMode = parseResult.data.mode;
    const configRef = db.collection('Companies').doc(cc).collection('config').doc('accounting');

    await db.runTransaction(async (t: any) => {
      const snap = await t.get(configRef);
      const beforeData = snap.exists ? snap.data() : null;

      t.set(configRef, {
        posting_mode: newMode,
        updated_at: FieldValue.serverTimestamp(),
        updated_by: uid,
      }, { merge: true });

      logAuditAction(t, db, {
        company_code: cc,
        branchCode: userData.branch_code || 'HQ',
        uid,
        name: userData.name || userData.user_name || '관리자',
        rank: userData.position_name || '사원',
        module: 'AccountingConfig',
        action: 'UPDATE',
        documentId: 'accounting',
        beforeData,
        afterData: { posting_mode: newMode },
      });
    });

    return NextResponse.json({ success: true, mode: newMode });
  } catch (error: any) {
    return apiError(error);
  }
}
