import { NextRequest, NextResponse } from 'next/server';
import { z } from 'zod';
import { adminDb } from '@/lib/firebaseAdmin';
import { verifyUser } from '@/lib/api-auth';
import { checkViewPermission } from '@/utils/permissions/serverPermissions';
import { apiError } from '@/lib/apiErrorResponse';
import { assertMonthOpen, AccountingMonthLockedError } from '@/lib/finance/monthLock';
import { logWORMEvent } from '@/lib/audit/wormLogger';
import { buildOpeningBalanceEntry } from '@/lib/finance/openingBalance';

const LineSchema = z.object({
  account_code: z.string().trim().min(1, '계정 코드가 필요합니다.'),
  account_name: z.string().optional().nullable(),
  debit: z.number().int().nonnegative('차변 금액은 0 이상의 정수여야 합니다.').default(0),
  credit: z.number().int().nonnegative('대변 금액은 0 이상의 정수여야 합니다.').default(0),
  memo: z.string().optional().nullable(),
}).refine(
  (l) => (l.debit > 0 && l.credit === 0) || (l.credit > 0 && l.debit === 0) || (l.debit === 0 && l.credit === 0),
  { message: '한 줄에는 차변 또는 대변 중 하나만 0보다 커야 합니다.' }
);

const PostBodySchema = z.object({
  base_date: z.string().regex(/^\d{4}-\d{2}-\d{2}$/, '유효한 기준일자(YYYY-MM-DD) 형식이어야 합니다.'),
  lines: z.array(LineSchema).min(1, '최소 1개 이상의 분개 줄이 필요합니다.').max(200, '분개 줄은 최대 200개까지 가능합니다.'),
});

interface RouteError extends Error {
  status?: number;
  code?: string;
}

interface FirestoreTx {
  get(refOrQuery: unknown): Promise<{
    exists?: boolean;
    forEach?: (cb: (doc: { id: string; data: () => Record<string, unknown> }) => void) => void;
    data?: () => unknown;
  }>;
  set(ref: unknown, data: unknown): unknown;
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
    const canView = isMasterOrAdmin || (await checkViewPermission(uid, company_code, 'canViewFinance', adminDb, userData));
    if (!canView) {
      return NextResponse.json({ error: '재무 조회 권한이 없습니다.' }, { status: 403 });
    }

    const companyDocRef = adminDb.collection('Companies').doc(company_code);
    const snap = await companyDocRef.collection('JournalEntries').where('source', '==', 'OPENING').get();

    let activeOpening: Record<string, unknown> | null = null;
    snap.forEach((doc: { id: string; data: () => Record<string, unknown> }) => {
      const data = doc.data();
      if (!data.reversed_by) {
        activeOpening = { id: doc.id, ...data };
      }
    });

    return NextResponse.json({
      success: true,
      exists: Boolean(activeOpening),
      entry: activeOpening,
    });
  } catch (error: unknown) {
    return apiError(error, '기초잔액 조회 중 오류가 발생했습니다.');
  }
}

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
    if (!isMasterOrAdmin) {
      return NextResponse.json({ error: '기초잔액 설정은 관리자(master/admin)만 가능합니다.' }, { status: 403 });
    }

    const rawBody = await req.json().catch(() => null);
    const parsed = PostBodySchema.safeParse(rawBody);
    if (!parsed.success) {
      const issue = parsed.error.issues[0];
      return NextResponse.json({ error: issue?.message || '잘못된 요청 형식입니다.' }, { status: 400 });
    }

    const { base_date, lines } = parsed.data;
    const companyDocRef = adminDb.collection('Companies').doc(company_code);
    const journalEntriesRef = companyDocRef.collection('JournalEntries');
    const newEntryRef = journalEntriesRef.doc();
    const entryId = newEntryRef.id;

    const txResult = await adminDb.runTransaction(async (tx: FirestoreTx) => {
      const openingQuery = journalEntriesRef.where('source', '==', 'OPENING');
      const existingSnap = await tx.get(openingQuery);

      let hasActiveOpening = false;
      if (existingSnap.forEach) {
        existingSnap.forEach((doc) => {
          const data = doc.data();
          if (!data.reversed_by) {
            hasActiveOpening = true;
          }
        });
      }

      if (hasActiveOpening) {
        const err: RouteError = new Error('이미 기초잔액이 있습니다. 다시 넣으려면 기존 기초 전표를 역분개하세요');
        err.status = 409;
        err.code = 'OPENING_EXISTS';
        throw err;
      }

      await assertMonthOpen(adminDb, company_code, base_date, tx);

      const openingData = buildOpeningBalanceEntry({
        baseDate: base_date,
        lines,
        uid,
      });

      const nowIso = new Date().toISOString();
      const entryDoc = {
        ...openingData,
        id: entryId,
        company_code,
        created_at: nowIso,
        updated_at: nowIso,
        creator_name: userData.displayName || userData.email || '관리자',
      };

      tx.set(newEntryRef, entryDoc);
      return { entryId, balancing_amount: openingData.balancing_amount, entryDoc };
    });

    try {
      await logWORMEvent({
        company_code,
        operator_uid: uid,
        actionType: 'CREATE',
        targetModule: 'finance_opening_balance',
        targetId: entryId,
        reason: '기초잔액 이관 전표 등록',
        before_state: null,
        after_state: {
          entry_id: entryId,
          base_date,
          total_amount: txResult.entryDoc.total_amount,
          balancing_amount: txResult.balancing_amount,
        },
      });
    } catch (wormErr) {
      console.error('[WORM] logWORMEvent failed:', wormErr);
    }

    return NextResponse.json({
      success: true,
      entry_id: txResult.entryId,
      balancing_amount: txResult.balancing_amount,
    }, { status: 200 });
  } catch (error: unknown) {
    if (error && typeof error === 'object' && 'status' in error) {
      const routeErr = error as RouteError;
      if (routeErr.status && routeErr.status < 500) {
        return NextResponse.json({ error: routeErr.message, code: routeErr.code }, { status: routeErr.status });
      }
    }
    if (error instanceof AccountingMonthLockedError) {
      return NextResponse.json({ error: error.message, code: error.code }, { status: error.status });
    }
    return apiError(error, '기초잔액 등록 중 오류가 발생했습니다.');
  }
}
