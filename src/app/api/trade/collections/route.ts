import { apiError } from '@/lib/apiErrorResponse';
import { NextRequest, NextResponse } from "next/server";
import { getAdminDb } from "@/lib/firebase-admin";
import { verifyUser } from "@/lib/api-auth";
import { calculateFxGainLoss } from '@/lib/finance/fxGainLossCalculator';
import { toKstDateString } from '@/lib/kst';
import { checkWritePermission } from "@/utils/permissions";
import { FieldValue } from "firebase-admin/firestore";
import { getPostingMode, resolveEntryStatus } from '@/lib/finance/postingMode';
import { checkModuleEntitlement } from '@/lib/moduleEntitlement';
import { buildCollectionLedger, buildCollectionJournal } from '@/services/sales/clientLedger';
import { assertMonthOpen, AccountingMonthLockedError } from '@/lib/finance/monthLock';
import { docBranchUid } from '@/lib/branch/docBranch';
import {
  claimInTx, recordInTx, hashRequestBody,
  IdempotencyKeyInvalidError, IdempotencyKeyReusedError,
} from '@/lib/idempotency/claimKey';

export async function POST(request: NextRequest) {
  try {
    const auth = await verifyUser(request);
    if (auth.error || !auth.uid || !auth.userData) return NextResponse.json({ error: auth.error || 'Unauthorized' }, { status: auth.status || 401 });
    const { uid, userData } = auth, adminDb = getAdminDb(), company_code = userData.company_code;
    if (!company_code) return NextResponse.json({ error: "No company associated" }, { status: 400 });

    const canWriteFinance = await checkWritePermission(uid, company_code, 'canWriteFinance', adminDb);
    const canWriteSales = await checkWritePermission(uid, company_code, 'canWriteSales', adminDb);
    if (!canWriteFinance && !canWriteSales) return NextResponse.json({ error: "canWriteSales 또는 canWriteFinance 권한이 필요합니다." }, { status: 403 });

    const body = await request.json().catch(() => ({}));
    const { payload, idempotencyKey } = body;
    if (!payload || typeof payload !== 'object') return NextResponse.json({ error: "Payload is required" }, { status: 400 });
    const clientId = typeof payload.client_id === 'string' && payload.client_id.trim() ? payload.client_id.trim() : null;

    if (payload.amount === undefined || typeof payload.amount !== 'number' || !Number.isInteger(payload.amount) || payload.amount <= 0) {
      return NextResponse.json({ error: "amount는 양의 정수여야 합니다." }, { status: 400 });
    }
    if (typeof payload.client !== 'string' || payload.client.trim().length === 0 || payload.client.length > 100) {
      return NextResponse.json({ error: "client는 1~100자 문자열이어야 합니다." }, { status: 400 });
    }

    let collectionDate = toKstDateString();
    if (payload.date !== undefined && payload.date !== null && payload.date !== '') {
      if (typeof payload.date !== 'string' || !/^\d{4}-\d{2}-\d{2}$/.test(payload.date)) return NextResponse.json({ error: "date는 YYYY-MM-DD 형식이어야 합니다." }, { status: 400 });
      collectionDate = payload.date;
    }

    const hasFa = payload.foreign_amount !== undefined && payload.foreign_amount !== null && payload.foreign_amount !== '';
    const hasBr = payload.booking_rate !== undefined && payload.booking_rate !== null && payload.booking_rate !== '';
    const hasSr = payload.settlement_rate !== undefined && payload.settlement_rate !== null && payload.settlement_rate !== '';
    if ((hasFa || hasBr || hasSr) && !(hasFa && hasBr && hasSr)) return NextResponse.json({ error: "외화 필드(foreign_amount, booking_rate, settlement_rate)는 셋 다 함께 제공되어야 합니다." }, { status: 400 });

    const isFx = hasFa && hasBr && hasSr;
    if (isFx) {
      const fa = Number(payload.foreign_amount), br = Number(payload.booking_rate), sr = Number(payload.settlement_rate);
      if (!Number.isFinite(fa) || fa <= 0 || !Number.isFinite(br) || br <= 0 || !Number.isFinite(sr) || sr <= 0) return NextResponse.json({ error: "외화 필드는 모두 양수여야 합니다." }, { status: 400 });
    }

    const hasReceivable = Boolean(payload.receivable_id);
    if ((isFx || hasReceivable) && !canWriteFinance) return NextResponse.json({ error: "외화 전표 또는 채권 연동 시 canWriteFinance 권한이 필요합니다." }, { status: 403 });

    let bodyHash = '';
    if (!idempotencyKey) {
      console.warn('[idem-missing] trade/collections');
    } else {
      bodyHash = hashRequestBody(payload);
    }

    const userRole = userData.role || 'user';
    let financeOn = false;
    try { financeOn = Boolean((await checkModuleEntitlement(company_code, 'finance', userRole))?.allowed); } catch { financeOn = false; }
    const postingMode = await getPostingMode(adminDb, company_code);

    const companyRef = adminDb.collection("Companies").doc(company_code);
    const collectionRef = companyRef.collection("Collections").doc();
    const collectionData: any = {
      client: payload.client.trim(), client_id: clientId, amount: payload.amount, date: collectionDate,
      method: payload.method, memo: payload.memo, created_by: uid, creator_name: userData.user_name || "관리자",
      created_at: FieldValue.serverTimestamp(),
    };
    let journalRef: any = null, journalData: any = null;

    const colLedger = buildCollectionLedger({
      collectionId: collectionRef.id, clientId, clientName: payload.client.trim(),
      amount: payload.amount, branchId: userData.branch || payload.branch_id || '', uid, occurredAt: collectionDate,
    });

    if (!isFx && financeOn) {
      journalData = buildCollectionJournal({ collectionId: collectionRef.id, amount: payload.amount, status: resolveEntryStatus(postingMode, 'AUTO'), uid, clientId, method: payload.method, date: collectionDate });
      if (journalData) collectionData.journal_entry_id = (journalRef = companyRef.collection("JournalEntries").doc()).id;
    }

    if (isFx) {
      const transactionType = payload.transaction_type || 'SALES_RECEIVABLE';
      const fxResult = calculateFxGainLoss({ currency: payload.currency || 'USD', foreignAmount: Number(payload.foreign_amount), bookingRate: Number(payload.booking_rate), settlementRate: Number(payload.settlement_rate), transactionType });
      collectionData.fx_result = fxResult;
      const { bookingAmountKrw, settlementAmountKrw, fxDiffKrw, fxType } = fxResult, absDiff = Math.abs(fxDiffKrw), lines: any[] = [];
      let totalAmount = 0;

      if (transactionType === 'SALES_RECEIVABLE') {
        if (fxType === 'FX_GAIN') {
          totalAmount = settlementAmountKrw;
          lines.push({ account_code: '103', account_name: '보통예금', debit: settlementAmountKrw, credit: 0 }, { account_code: '108', account_name: '외상매출금', debit: 0, credit: bookingAmountKrw }, { account_code: '907', account_name: '외환차익', debit: 0, credit: absDiff });
        } else if (fxType === 'FX_LOSS') {
          totalAmount = bookingAmountKrw;
          lines.push({ account_code: '103', account_name: '보통예금', debit: settlementAmountKrw, credit: 0 }, { account_code: '952', account_name: '외환차손', debit: absDiff, credit: 0 }, { account_code: '108', account_name: '외상매출금', debit: 0, credit: bookingAmountKrw });
        } else {
          totalAmount = settlementAmountKrw;
          lines.push({ account_code: '103', account_name: '보통예금', debit: settlementAmountKrw, credit: 0 }, { account_code: '108', account_name: '외상매출금', debit: 0, credit: bookingAmountKrw });
        }
      } else {
        if (fxType === 'FX_GAIN') {
          totalAmount = bookingAmountKrw;
          lines.push({ account_code: '251', account_name: '외상매입금', debit: bookingAmountKrw, credit: 0 }, { account_code: '103', account_name: '보통예금', debit: 0, credit: settlementAmountKrw }, { account_code: '907', account_name: '외환차익', debit: 0, credit: absDiff });
        } else if (fxType === 'FX_LOSS') {
          totalAmount = settlementAmountKrw;
          lines.push({ account_code: '251', account_name: '외상매입금', debit: bookingAmountKrw, credit: 0 }, { account_code: '103', account_name: '보통예금', debit: 0, credit: settlementAmountKrw }, { account_code: '952', account_name: '외환차손', debit: absDiff, credit: 0 });
        } else {
          totalAmount = bookingAmountKrw;
          lines.push({ account_code: '251', account_name: '외상매입금', debit: bookingAmountKrw, credit: 0 }, { account_code: '103', account_name: '보통예금', debit: 0, credit: settlementAmountKrw });
        }
      }

      const sumDebit = lines.reduce((acc, l) => acc + l.debit, 0), sumCredit = lines.reduce((acc, l) => acc + l.credit, 0);
      if (sumDebit !== sumCredit || sumDebit !== totalAmount || totalAmount <= 0) return NextResponse.json({ error: '전표 차대 불일치 또는 금액 오류입니다.' }, { status: 400 });

      journalRef = companyRef.collection("JournalEntries").doc();
      journalData = {
        type: 'MANUAL', date: collectionDate, description: `[외환차손익 자동전표] ${payload.client.trim()} (${fxResult.description})`,
        total_amount: totalAmount, lines, status: resolveEntryStatus(postingMode, 'AUTO'), source: 'FX_SETTLEMENT',
        currency: payload.currency || 'USD', foreign_amount: Number(payload.foreign_amount),
        booking_rate: Number(payload.booking_rate), settlement_rate: Number(payload.settlement_rate),
        created_at: FieldValue.serverTimestamp(), created_by: uid
      };
      collectionData.journal_entry_id = journalRef.id;
    }

    const txResult = await adminDb.runTransaction(async (t) => {
      let claimRef: any = null;
      if (idempotencyKey) {
        const claimResult = await claimInTx(t, adminDb, { cc: company_code, uid, scope: 'collection', key: String(idempotencyKey), bodyHash });
        if ('replay' in claimResult) return claimResult.replay;
        claimRef = claimResult.claim;
      }

      let recSnap: any = null, recRef: any = null;
      if (payload.receivable_id) {
        recRef = companyRef.collection("clientReceivables").doc(payload.receivable_id);
        recSnap = await t.get(recRef);
      }
      const sourceRec = recSnap?.exists ? recSnap.data() : null;
      const branchUid = docBranchUid({ actor: userData, source: sourceRec });
      collectionData.branch_uid = branchUid;
      if (journalData) {
        journalData.branch_uid = branchUid;
        await assertMonthOpen(adminDb, company_code, journalData.date || collectionDate, t);
      }
      t.set(collectionRef, collectionData);
      if (colLedger && !payload.receivable_id) t.set(companyRef.collection("clientReceivables").doc(colLedger.id), { ...colLedger.data, branch_uid: branchUid });
      if (journalRef && journalData) t.set(journalRef, journalData);
      if (recRef && recSnap && recSnap.exists) {
        const recData = recSnap.data()!;
        const newCollected = Number(recData.totalCollected || 0) + Number(payload.amount);
        const totalSales = Number(recData.totalSales || recData.amount || 0);
        t.set(recRef, { totalCollected: newCollected, receivable: Math.max(0, totalSales - newCollected), status: newCollected >= totalSales ? 'PAID' : 'PARTIAL', last_collected_at: FieldValue.serverTimestamp() }, { merge: true });
      }

      const responsePayload = { success: true, docId: collectionRef.id, journal_entry_id: journalRef?.id ?? null };
      if (claimRef) recordInTx(t, claimRef, { bodyHash, response: responsePayload });
      return responsePayload;
    });

    return NextResponse.json(txResult);
  } catch (error: unknown) {
    if (error instanceof IdempotencyKeyInvalidError || (error as any)?.code === 'IDEMPOTENCY_KEY_INVALID') {
      return NextResponse.json({ error: 'Invalid idempotency key', code: 'IDEMPOTENCY_KEY_INVALID' }, { status: 400 });
    }
    if (error instanceof IdempotencyKeyReusedError || (error as any)?.code === 'IDEMPOTENCY_KEY_REUSED') {
      return NextResponse.json({ error: 'Idempotency key reused with different payload', code: 'IDEMPOTENCY_KEY_REUSED' }, { status: 409 });
    }
    if (error instanceof AccountingMonthLockedError) {
      return NextResponse.json({ error: error.message, code: error.code }, { status: error.status });
    }
    return apiError(error, '수금/지급 등록 중 서버 오류가 발생했습니다.', 500);
  }
}
