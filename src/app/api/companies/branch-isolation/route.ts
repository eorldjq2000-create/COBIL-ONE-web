import { NextRequest, NextResponse } from 'next/server';
import { z } from 'zod';
import { FieldValue } from 'firebase-admin/firestore';
import { getAdminDb } from '@/lib/firebase-admin';
import { verifyTokenWithMfa } from '@/lib/api-auth';
import { logWORMEvent } from '@/lib/audit/wormLogger';
import { apiError } from '@/lib/apiErrorResponse';
import { collectChecklist } from './checklist';

const postBodySchema = z
  .object({
    enabled: z.boolean(),
    confirmHqListVersion: z.string().max(64).optional(),
  })
  .strict();

export async function GET(req: NextRequest) {
  try {
    const auth = await verifyTokenWithMfa(req);
    if (auth.status !== 200 || !auth.uid || !auth.userData) {
      return NextResponse.json({ error: auth.error || 'Unauthorized' }, { status: auth.status || 401 });
    }
    const { userData } = auth;
    if (userData.role !== 'master') {
      return NextResponse.json({ error: '대표만 지점 격리 점검표를 조회할 수 있습니다.' }, { status: 403 });
    }
    const cc = userData.company_code;
    if (!cc) {
      return NextResponse.json({ error: '회사 정보가 없습니다.' }, { status: 400 });
    }

    const db = getAdminDb();
    const [companySnap, checklist] = await Promise.all([
      db.collection('Companies').doc(cc).get(),
      collectChecklist(db, cc),
    ]);

    const enabled = companySnap.exists ? companySnap.data()?.branch_isolation === true : false;
    return NextResponse.json({ enabled, checklist });
  } catch (err: unknown) {
    return apiError(err, '지점 격리 점검표 조회 중 오류가 발생했습니다.');
  }
}

export async function POST(req: NextRequest) {
  try {
    const auth = await verifyTokenWithMfa(req);
    if (auth.status !== 200 || !auth.uid || !auth.userData) {
      return NextResponse.json({ error: auth.error || 'Unauthorized' }, { status: auth.status || 401 });
    }
    const { uid, userData } = auth;
    if (userData.role !== 'master') {
      return NextResponse.json({ error: '대표만 지점 격리 스위치를 변경할 수 있습니다.' }, { status: 403 });
    }
    const cc = userData.company_code;
    if (!cc) {
      return NextResponse.json({ error: '회사 정보가 없습니다.' }, { status: 400 });
    }

    let rawBody: unknown;
    try {
      rawBody = await req.json();
    } catch {
      return NextResponse.json({ error: '잘못된 JSON 형식입니다.' }, { status: 400 });
    }

    const parsed = postBodySchema.safeParse(rawBody);
    if (!parsed.success) {
      return NextResponse.json({ error: '요청 본문이 올바르지 않습니다.' }, { status: 400 });
    }

    const { enabled: nextEnabled, confirmHqListVersion } = parsed.data;

    const db = getAdminDb();
    const companyRef = db.collection('Companies').doc(cc);
    const companySnap = await companyRef.get();
    const currentEnabled = companySnap.exists ? companySnap.data()?.branch_isolation === true : false;

    if (nextEnabled === currentEnabled) {
      return NextResponse.json({ changed: false });
    }

    if (!nextEnabled) {
      await companyRef.update({
        branch_isolation: false,
        branch_isolation_changed_at: FieldValue.serverTimestamp(),
        branch_isolation_changed_by: uid,
      });

      try {
        await logWORMEvent({
          company_code: cc,
          operator_uid: uid,
          actionType: 'UPDATE',
          targetModule: 'Companies.branch_isolation',
          targetId: cc,
          reason: '지점 격리 스위치 변경',
          changesBefore: { branch_isolation: currentEnabled },
          changesAfter: { branch_isolation: false },
        });
      } catch {
        console.error('[WORM] branch isolation log failed');
      }

      return NextResponse.json({ changed: true });
    }

    const checklist = await collectChecklist(db, cc);
    if (!checklist.ready) {
      return NextResponse.json(
        { code: 'CHECKLIST_NOT_READY', checklist },
        { status: 409 }
      );
    }

    if (confirmHqListVersion !== checklist.hqListVersion) {
      return NextResponse.json(
        { code: 'HQ_LIST_CHANGED', checklist },
        { status: 409 }
      );
    }

    await companyRef.update({
      branch_isolation: true,
      branch_isolation_changed_at: FieldValue.serverTimestamp(),
      branch_isolation_changed_by: uid,
    });

    try {
      await logWORMEvent({
        company_code: cc,
        operator_uid: uid,
        actionType: 'UPDATE',
        targetModule: 'Companies.branch_isolation',
        targetId: cc,
        reason: '지점 격리 스위치 변경',
        changesBefore: { branch_isolation: currentEnabled },
        changesAfter: { branch_isolation: true },
      });
    } catch {
      console.error('[WORM] branch isolation log failed');
    }

    return NextResponse.json({ changed: true });
  } catch (err: unknown) {
    return apiError(err, '지점 격리 스위치 변경 중 오류가 발생했습니다.');
  }
}
