import { NextRequest, NextResponse } from 'next/server';
import { adminDb } from '@/lib/firebaseAdmin';
import { verifyUser } from '@/lib/api-auth';
import { checkViewPermission } from '@/utils/permissions/serverPermissions';
import { apiError } from '@/lib/apiErrorResponse';
import { assertMonthOpen, AccountingMonthLockedError } from '@/lib/finance/monthLock';
import { logWORMEvent } from '@/lib/audit/wormLogger';
import { buildOpeningBalanceEntry } from '@/lib/finance/openingBalance';
import { docBranchUid } from '@/lib/branch/docBranch';
import { PostBodySchema, validateBalancingAck, type RouteError, type FirestoreTx } from './route.parts';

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
    const openingData = buildOpeningBalanceEntry({
      baseDate: base_date,
      lines,
      uid,
    });

    const ackCheck = validateBalancingAck(openingData, parsed.data);
    if (!ackCheck.valid) {
      return NextResponse.json(ackCheck.response, { status: ackCheck.status });
    }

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

      const nowIso = new Date().toISOString();
      const branch_uid = docBranchUid({ actor: userData });
      const entryDoc = {
        ...openingData,
        id: entryId,
        company_code,
        created_at: nowIso,
        updated_at: nowIso,
        creator_name: userData.displayName || userData.email || '관리자',
        branch_uid,
      };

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
          total_amount: entryDoc.total_amount,
          balancing_amount: openingData.balancing_amount,
        },
      }, tx);

      tx.set(newEntryRef, entryDoc);

      return {
        entryId,
        balancing_amount: openingData.balancing_amount,
        balancing_side: openingData.balancing_side,
        entryDoc,
      };
    });

    return NextResponse.json({
      success: true,
      entry_id: txResult.entryId,
      balancing_amount: txResult.balancing_amount,
      balancing_side: txResult.balancing_side,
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
