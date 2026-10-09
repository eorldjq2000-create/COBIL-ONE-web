import { NextRequest, NextResponse } from 'next/server';
import { z } from 'zod';
import { getAdminDb } from '@/lib/firebase-admin';
import { verifyUser } from '@/lib/api-auth';
import { apiError } from '@/lib/apiErrorResponse';
import { readTokenState, writeConsume } from '@/services/tokens/tokenLedger';
import { qmsDenied } from '@/lib/qms/qmsPermission';
import { toKstDateString, toKstDateTimeString } from '@/lib/kst';
import { computeNewRetentionUntil, priceFor } from '@/lib/qms/retentionExtend.logic';

const extendSchema = z.object({
  ids: z.array(z.string().min(1)).min(1).max(100),
  idempotency_key: z.string().uuid(),
});

export async function POST(req: NextRequest) {
  try {
    const authResult = await verifyUser(req);
    if (authResult.error || !authResult.userData) {
      return NextResponse.json({ error: authResult.error || 'Unauthorized' }, { status: authResult.status || 401 });
    }

    const user_company_code = authResult.userData.company_code;
    if (!user_company_code) {
      return NextResponse.json({ error: '소속 회사 정보가 누락되었습니다.' }, { status: 403 });
    }

    {
      const d = await qmsDenied(authResult.uid, authResult.userData, 'write');
      if (d) return d;
    }

    const body = await req.json().catch(() => null);
    if (!body) {
      return NextResponse.json({ error: '올바른 요청 본문이 필요합니다.' }, { status: 400 });
    }

    const parsed = extendSchema.safeParse(body);
    if (!parsed.success) {
      return NextResponse.json(
        { error: '요청 형식이 올바르지 않습니다.', details: parsed.error.issues },
        { status: 400 }
      );
    }

    const { ids, idempotency_key } = parsed.data;
    const uniqueIds = Array.from(new Set(ids));
    const n = uniqueIds.length;
    if (n === 0 || n > 100) {
      return NextResponse.json({ error: '연장 대상 기록 수는 1~100건이어야 합니다.' }, { status: 400 });
    }

    const requiredCoins = priceFor(n);
    const adminDb = getAdminDb();
    const idemRef = adminDb
      .collection('Companies')
      .doc(user_company_code)
      .collection('System_Idempotency_Logs')
      .doc(idempotency_key);

    const txResult = await adminDb.runTransaction(async (t) => {
      // ① System_Idempotency_Logs/{key} get
      const idemSnap = await t.get(idemRef);
      if (idemSnap.exists) {
        return { duplicate: true };
      }

      // ② readTokenState
      const tokenState = await readTokenState(t, adminDb, user_company_code);

      // ③ 각 qms_inspection_results/{id} get
      const inspCollection = adminDb
        .collection('Companies')
        .doc(user_company_code)
        .collection('qms_inspection_results');
      const inspRefs = uniqueIds.map((id) => inspCollection.doc(id));
      const inspSnaps = await Promise.all(inspRefs.map((ref) => t.get(ref)));

      for (let i = 0; i < inspSnaps.length; i++) {
        if (!inspSnaps[i].exists) {
          const err = new Error('INSPECTION_NOT_FOUND');
          (err as any).statusCode = 404;
          (err as any).code = 'NOT_FOUND';
          throw err;
        }
      }

      // ④ 잔액 < priceFor(n) 이면 402
      if (tokenState.balance < requiredCoins) {
        const err = new Error('INSUFFICIENT_COINS');
        (err as any).statusCode = 402;
        (err as any).code = 'INSUFFICIENT_TOKENS';
        throw err;
      }

      // ⑤ 쓰기: 각 기록 retention_until, retention_extended_at, retention_extended_by
      const nowKst = toKstDateTimeString();
      const todayKst = toKstDateString();
      const updatedItems: Array<{ id: string; retention_until: string }> = [];

      for (let i = 0; i < inspSnaps.length; i++) {
        const snap = inspSnaps[i];
        const data = snap.data() || {};
        const newRetentionUntil = computeNewRetentionUntil({
          documentDate: data.created_at || data.inspection_date || '',
          extensionMonths: data.extension_months,
          retentionUntil: data.retention_until,
          todayKst,
        });

        t.update(inspRefs[i], {
          retention_until: newRetentionUntil,
          retention_extended_at: nowKst,
          retention_extended_by: authResult.uid,
        });

        updatedItems.push({
          id: uniqueIds[i],
          retention_until: newRetentionUntil,
        });
      }

      writeConsume(t, adminDb, tokenState, {
        amount: requiredCoins,
        type: 'QMS_ATTACHMENT_EXTENSION',
        description: `QMS 검사 기록 ${n}건 보관 12개월 연장`,
        uid: authResult.uid,
      });

      t.set(idemRef, {
        type: 'QMS_RETENTION_EXTEND',
        ids: uniqueIds,
        created_at: nowKst,
      });

      return {
        duplicate: false,
        deductedCoins: requiredCoins,
        items: updatedItems,
      };
    });

    if (txResult.duplicate) {
      return NextResponse.json({ success: true, duplicate: true });
    }

    return NextResponse.json({
      success: true,
      deductedCoins: txResult.deductedCoins,
      items: txResult.items,
    });
  } catch (error: any) {
    if (error?.statusCode === 404 || error?.code === 'NOT_FOUND') {
      return NextResponse.json({ error: '검사 기록을 찾을 수 없습니다.' }, { status: 404 });
    }
    if (
      error?.statusCode === 402 ||
      error?.code === 'INSUFFICIENT_TOKENS' ||
      error?.message === 'INSUFFICIENT_COINS'
    ) {
      return NextResponse.json(
        { error: '보관 기한 연장을 위한 잔여 코인이 부족합니다.' },
        { status: 402 }
      );
    }
    console.error('QMS retention extend API error:', error);
    return apiError(error, 'QMS 보관기간 연장 처리 중 서버 오류가 발생했습니다.', 500);
  }
}
