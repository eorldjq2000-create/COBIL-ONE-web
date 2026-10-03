import { NextRequest, NextResponse } from 'next/server';
import { FieldValue } from 'firebase-admin/firestore';
import { adminDb } from '@/lib/firebaseAdmin';
import { verifyUser } from '@/lib/api-auth';
import { checkWritePermission, checkViewPermission } from '@/utils/permissions/serverPermissions';
import { apiError } from '@/lib/apiErrorResponse';
import { toKstDateString } from '@/lib/kst';
import { CASH_ACCOUNT_CODES } from '@/lib/finance/cashAccounts';

export async function POST(req: NextRequest) {
  try {
    const authResult = await verifyUser(req);
    if (authResult.status !== 200 || !authResult.userData) {
      return NextResponse.json({ error: authResult.error || 'Unauthorized' }, { status: authResult.status !== 200 ? authResult.status : 401 });
    }

    const { uid, userData } = authResult;
    const company_code = userData.company_code;
    if (!company_code) {
      return NextResponse.json({ error: 'Company code required' }, { status: 400 });
    }

    const isMasterOrAdmin = userData.role === 'master' || userData.role === 'admin';
    const canWrite = isMasterOrAdmin || (await checkWritePermission(uid, company_code, 'canWriteFinance', adminDb));
    if (!canWrite) {
      return NextResponse.json({ error: '재무/자금 쓰기 권한이 없습니다. (권한: canWriteFinance)' }, { status: 403 });
    }

    const body = await req.json().catch(() => null);
    if (!body || typeof body !== 'object') {
      return NextResponse.json({ error: '잘못된 요청 형식입니다.' }, { status: 400 });
    }

    const { type, amount, category, memo, idempotencyKey } = body as Record<string, unknown>;

    if (type !== 'IN' && type !== 'OUT') {
      return NextResponse.json({ error: '유효한 type(IN 또는 OUT)이 필요합니다.' }, { status: 400 });
    }

    if (
      typeof amount !== 'number' ||
      !Number.isInteger(amount) ||
      amount <= 0 ||
      amount > 1_000_000_000
    ) {
      return NextResponse.json({ error: '금액은 1 이상 10억 이하의 정수여야 합니다.' }, { status: 400 });
    }

    if (category !== undefined && category !== null && typeof category !== 'string') {
      return NextResponse.json({ error: 'category는 문자열이어야 합니다.' }, { status: 400 });
    }
    if (typeof category === 'string' && category.length > 100) {
      return NextResponse.json({ error: 'category는 100자를 초과할 수 없습니다.' }, { status: 400 });
    }

    if (memo !== undefined && memo !== null && typeof memo !== 'string') {
      return NextResponse.json({ error: 'memo는 문자열이어야 합니다.' }, { status: 400 });
    }
    if (typeof memo === 'string' && memo.length > 200) {
      return NextResponse.json({ error: 'memo는 200자를 초과할 수 없습니다.' }, { status: 400 });
    }

    if (!idempotencyKey || typeof idempotencyKey !== 'string' || idempotencyKey.trim().length === 0) {
      return NextResponse.json({ error: 'idempotencyKey가 필요합니다.' }, { status: 400 });
    }

    const idemRef: FirebaseFirestore.DocumentReference = adminDb.collection('IdempotencyKeys').doc(idempotencyKey.trim());
    const cashFlowCol = adminDb.collection('Companies').doc(company_code).collection('CashFlows');

    const txResult = await adminDb.runTransaction(async (tx: FirebaseFirestore.Transaction) => {
      const idemSnap = await tx.get(idemRef);
      if (idemSnap.exists) {
        const existingData = idemSnap.data() as { response?: unknown } | undefined;
        return {
          response: existingData?.response || { success: true },
        };
      }

      const newFlowRef: FirebaseFirestore.DocumentReference = cashFlowCol.doc();
      const date = toKstDateString();
      const created_by = userData.user_name || userData.displayName || '담당자';
      const cleanCategory = (typeof category === 'string' && category.trim())
        ? category.trim()
        : (type === 'IN' ? '매출 수금' : '일반 지출');
      const cleanMemo = typeof memo === 'string' ? memo.trim() : '';

      const flowDoc = {
        type,
        amount,
        category: cleanCategory,
        memo: cleanMemo,
        date,
        created_at: FieldValue.serverTimestamp(),
        created_by,
        created_by_uid: uid,
      };

      tx.set(newFlowRef, flowDoc);

      const responsePayload = {
        success: true,
        id: newFlowRef.id,
      };

      tx.set(idemRef, {
        company_code,
        idempotencyKey: idempotencyKey.trim(),
        id: newFlowRef.id,
        response: responsePayload,
        created_at: FieldValue.serverTimestamp(),
      });

      return {
        response: responsePayload,
      };
    });

    return NextResponse.json(txResult.response, { status: 200 });
  } catch (error: unknown) {
    return apiError(error, '자금 수지 내역 저장 중 오류가 발생했습니다.');
  }
}

export async function GET(req: NextRequest) {
  try {
    const authResult = await verifyUser(req);
    if (authResult.status !== 200 || !authResult.userData) {
      return NextResponse.json({ error: authResult.error || 'Unauthorized' }, { status: authResult.status !== 200 ? authResult.status : 401 });
    }

    const { uid, userData } = authResult;
    const company_code = userData.company_code;
    if (!company_code) {
      return NextResponse.json({ error: 'Company code required' }, { status: 400 });
    }

    const isMasterOrAdmin = userData.role === 'master' || userData.role === 'admin';
    const canRead =
      isMasterOrAdmin ||
      (await checkViewPermission(uid, company_code, 'canViewFinance', adminDb, userData)) ||
      (await checkWritePermission(uid, company_code, 'canWriteFinance', adminDb));

    if (!canRead) {
      return NextResponse.json({ error: '재무 열람 권한이 없습니다.' }, { status: 403 });
    }

    const summary = req.nextUrl.searchParams.get('summary');
    if (summary === 'opening') {
      const snap = await adminDb
        .collection('Companies')
        .doc(company_code)
        .collection('JournalEntries')
        .where('source', '==', 'OPENING')
        .get();

      let hasActiveOpening = false;
      let openingBalance = 0;

      snap.forEach((docSnap: FirebaseFirestore.QueryDocumentSnapshot) => {
        const data = docSnap.data() as {
          reversed_by?: unknown;
          lines?: Array<{ account_code?: string; debit?: number; credit?: number }>;
        };
        if (!data.reversed_by) {
          hasActiveOpening = true;
          const lines = Array.isArray(data.lines) ? data.lines : [];
          for (const line of lines) {
            if (line.account_code && CASH_ACCOUNT_CODES.has(line.account_code)) {
              openingBalance += (Number(line.debit) || 0) - (Number(line.credit) || 0);
            }
          }
        }
      });

      if (!hasActiveOpening) {
        return NextResponse.json({ openingBalance: null }, { status: 200 });
      }

      return NextResponse.json({ openingBalance }, { status: 200 });
    }

    return NextResponse.json({ error: '지원하지 않는 summary 파라미터입니다.' }, { status: 400 });
  } catch (error: unknown) {
    return apiError(error, '자금 수지 조회 중 오류가 발생했습니다.');
  }
}
