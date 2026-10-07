import { NextRequest, NextResponse } from 'next/server';
import { z } from 'zod';
import { adminDb } from '@/lib/firebaseAdmin';
import { verifyUser } from '@/lib/api-auth';
import { checkWritePermission } from '@/utils/permissions';
import { apiError } from '@/lib/apiErrorResponse';
import { assertMonthOpen, AccountingMonthLockedError } from '@/lib/finance/monthLock';
import { logWORMEvent } from '@/lib/audit/wormLogger';
import { toKstDateString } from '@/lib/kst';
import { buildReversalEntry, type ReversalOriginalEntry } from '@/lib/finance/reversal';
import { docBranchUid } from '@/lib/branch/docBranch';

const ReverseBodySchema = z.object({
  entryId: z.string().min(1, '전표 ID가 필요합니다.'),
  reason: z.string().trim().min(1, '역분개 사유를 입력하세요.').max(200, '역분개 사유는 최대 200자입니다.'),
});

interface RouteError extends Error {
  status?: number;
  code?: string;
}

interface FirestoreTransaction {
  get(ref: unknown): Promise<{ exists: boolean; data: () => unknown }>;
  set(ref: unknown, data: unknown, options?: unknown): unknown;
  update(ref: unknown, data: unknown): unknown;
}

export async function POST(req: NextRequest) {
  try {
    const { uid, userData, status, error } = await verifyUser(req);
    if (status !== 200 || !userData) {
      return NextResponse.json({ error: error || 'Unauthorized' }, { status: 401 });
    }

    const rawBody = await req.json().catch(() => null);
    const parsedBody = ReverseBodySchema.safeParse(rawBody);
    if (!parsedBody.success) {
      const issue = parsedBody.error.issues[0];
      return NextResponse.json({ error: issue?.message || '잘못된 요청 데이터입니다.' }, { status: 400 });
    }

    const { entryId, reason } = parsedBody.data;

    const company_code = userData.company_code;
    if (!company_code) {
      return NextResponse.json({ error: 'Company code required' }, { status: 400 });
    }

    const isMasterOrAdmin = userData.role === 'master' || userData.role === 'admin';
    const canWrite = isMasterOrAdmin || (await checkWritePermission(uid, company_code, 'canWriteFinance', adminDb));
    if (!canWrite) {
      return NextResponse.json(
        { error: '재무/회계 수정 권한이 없습니다. (권한: canWriteFinance)' },
        { status: 403 }
      );
    }

    const todayKst = toKstDateString();
    const companyDocRef = adminDb.collection('Companies').doc(company_code);
    const originalRef = companyDocRef.collection('JournalEntries').doc(entryId);
    const reversalRef = companyDocRef.collection('JournalEntries').doc();
    const reversalEntryId = reversalRef.id;

    const transactionResult = await adminDb.runTransaction(async (transaction: FirestoreTransaction) => {
      const origSnap = await transaction.get(originalRef);
      if (!origSnap.exists) {
        const err: RouteError = new Error('전표를 찾을 수 없습니다.');
        err.status = 404;
        throw err;
      }

      const origData = (origSnap.data() || {}) as Record<string, unknown>;

      if (origData.status !== 'POSTED' && origData.status !== 'APPROVED') {
        const err: RouteError = new Error('확정되거나 승인된 전표만 역분개할 수 있습니다.');
        err.status = 409;
        err.code = 'NOT_POSTED';
        throw err;
      }

      if (origData.reversed_by) {
        const err: RouteError = new Error('이미 역분개된 전표입니다.');
        err.status = 409;
        err.code = 'ALREADY_REVERSED';
        throw err;
      }

      if (origData.source === 'REVERSAL' || origData.reverse_of) {
        const err: RouteError = new Error('역분개 전표는 다시 역분개할 수 없습니다.');
        err.status = 409;
        err.code = 'CANNOT_REVERSE_REVERSAL';
        throw err;
      }

      await assertMonthOpen(adminDb, company_code, todayKst, transaction);

      const reversalData = buildReversalEntry(
        { ...(origData as unknown as ReversalOriginalEntry), id: entryId },
        { uid, date: todayKst, reason }
      );

      const nowIso = new Date().toISOString();
      const branch_uid = docBranchUid({ actor: userData, source: origData });
      const reversalDoc = {
        ...reversalData,
        id: reversalEntryId,
        created_at: nowIso,
        updated_at: nowIso,
        created_by: uid,
        creator_name: userData.displayName || userData.email || '시스템',
        company_code,
        version: 1,
        branch_uid,
      };

      transaction.set(reversalRef, reversalDoc);

      const origVersion = typeof origData.version === 'number' ? origData.version : 0;
      transaction.update(originalRef, {
        reversed_by: reversalEntryId,
        reversed_at: nowIso,
        reversed_reason: reason,
        updated_at: nowIso,
        version: origVersion + 1,
      });

      return { origData, reversalDoc };
    });

    try {
      await logWORMEvent({
        company_code,
        operator_uid: uid,
        actionType: 'CREATE',
        targetModule: 'finance_journal_reversal',
        targetId: reversalEntryId,
        reason,
        before_state: {
          id: entryId,
          status: transactionResult.origData.status,
          total_amount: transactionResult.origData.total_amount,
          lines: transactionResult.origData.lines,
        },
        after_state: {
          reversal_entry_id: reversalEntryId,
          reversed_original_id: entryId,
          lines: transactionResult.reversalDoc.lines,
          total_amount: transactionResult.reversalDoc.total_amount,
        },
      });
    } catch (wormError) {
      console.error('[WORM] logWORMEvent failed:', wormError);
    }

    return NextResponse.json({ success: true, reversal_entry_id: reversalEntryId }, { status: 200 });
  } catch (error: unknown) {
    if (
      error instanceof AccountingMonthLockedError ||
      (typeof error === 'object' && error !== null && 'code' in error && error.code === 'ACCOUNTING_MONTH_LOCKED')
    ) {
      const lockedErr = error as AccountingMonthLockedError;
      return NextResponse.json(
        {
          error: lockedErr.message || `${lockedErr.month || '해당 월'}은 회계 마감된 달입니다`,
          code: 'ACCOUNTING_MONTH_LOCKED',
        },
        { status: 409 }
      );
    }

    const routeErr = error as RouteError;
    if (routeErr?.code === 'NOT_POSTED' || routeErr?.code === 'ALREADY_REVERSED' || routeErr?.code === 'CANNOT_REVERSE_REVERSAL') {
      return NextResponse.json({ error: routeErr.message, code: routeErr.code }, { status: 409 });
    }

    if (routeErr?.status === 404) {
      return NextResponse.json({ error: routeErr.message }, { status: 404 });
    }

    return apiError(error);
  }
}
