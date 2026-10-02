import { apiError } from '@/lib/apiErrorResponse';
import { NextRequest, NextResponse } from "next/server";
import { verifyUser } from "@/lib/api-auth";
import { getAdminDb } from "@/lib/firebase-admin";
import { checkWritePermission } from "@/utils/permissions";
import { isAllowedOrigin } from "@/lib/security/originGuard";
import { computeArAging } from "@/lib/finance/arAging";
import { toKstDateString } from "@/lib/kst";
import { FieldValue } from "firebase-admin/firestore";
import { getPostingMode, resolveEntryStatus } from "@/lib/finance/postingMode";
import { assertMonthOpen, AccountingMonthLockedError } from "@/lib/finance/monthLock";

export const dynamic = "force-dynamic";

export async function POST(request: NextRequest) {
  try {
    const origin = request.headers.get("origin") || request.headers.get("referer");
    const siteUrl = process.env.NEXT_PUBLIC_SITE_URL || "http://localhost:3000";

    // CSRF Protection
    if (!isAllowedOrigin(origin, siteUrl)) {
      return NextResponse.json({ error: "CSRF Token missing or invalid origin" }, { status: 403 });
    }
    const authResult = await verifyUser(request);
    if (authResult.error || !authResult.userData) {
      return NextResponse.json({ error: authResult.error || "Unauthorized" }, { status: authResult.status || 401 });
    }
    const uid = authResult.uid;
    const company_code = authResult.userData.company_code;
    if (!uid || !company_code) {
      return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
    }
    const adminDb = getAdminDb();
    const callerRole = authResult.userData.role || '';
    const isMasterOrAdmin = callerRole === 'master' || callerRole === 'admin' || callerRole === '대표';
    const hasPerm = isMasterOrAdmin || await checkWritePermission(uid, company_code, 'canWriteFinance', adminDb);
    if (!hasPerm) {
      return NextResponse.json({ error: "canWriteFinance 권한이 필요합니다." }, { status: 403 });
    }
    const idempotencyKey = request.headers.get("Idempotency-Key") || request.headers.get("idempotency-key");
    if (!idempotencyKey || !/^[A-Za-z0-9-]{8,64}$/.test(idempotencyKey)) {
      return NextResponse.json({ error: "유효한 Idempotency-Key 헤더(영숫자·하이픈 8~64자)가 필요합니다." }, { status: 400 });
    }

    const body = await request.json().catch(() => ({}));
    if (body?.reason !== undefined && (typeof body.reason !== 'string' || body.reason.length > 200)) {
      return NextResponse.json({ error: "reason은 200자 이하의 문자열이어야 합니다." }, { status: 400 });
    }
    const reason = typeof body?.reason === 'string' && body.reason.trim() ? body.reason.trim() : '연령분석 기반 대손충당금 설정';

    const companyRef = adminDb.collection("Companies").doc(company_code);
    const idempotencyRef = companyRef.collection("System_Idempotency_Logs").doc(idempotencyKey);

    // 0. 멱등 키 조회를 금액 계산·409 판정보다 먼저 실행
    const existingIdemp = await idempotencyRef.get();
    if (existingIdemp.exists) {
      const data = existingIdemp.data();
      return NextResponse.json({
        success: true,
        id: data?.journal_entry_id,
        amount: data?.amount,
        targetAllowance: data?.targetAllowance,
        currentAllowance: data?.currentAllowance,
        idempotent: true,
        message: "기존에 처리된 대손충당금 전표입니다.",
      }, { status: 200 });
    }

    // 1. 서버 기반 SalesOrders 및 Collections 조회 후 목표 대손충당금 계산 (클라이언트 금액 무시)
    const [ordersSnap, collectionsSnap] = await Promise.all([
      companyRef.collection('SalesOrders').get(),
      companyRef.collection('Collections').get(),
    ]);

    const orders = ordersSnap.docs.map((d) => ({ id: d.id, ...d.data() }));
    const collections = collectionsSnap.docs.map((d) => ({ id: d.id, ...d.data() }));

    const agingResult = computeArAging(orders, collections, toKstDateString());
    const targetAllowance = agingResult.targetAllowance;

    const lockRef = companyRef.collection("FinanceLocks").doc("bad_debt_allowance");
    const entryRef = companyRef.collection("JournalEntries").doc();

    const postingMode = await getPostingMode(adminDb, company_code);

    const txResult = await adminDb.runTransaction(async (t) => {
      // 모든 get 은 첫 쓰기보다 먼저 실행 (1. 멱등키, 2. 동시성 락, 3. 기존 대손충당금 전표 쿼리)
      const idempSnap = await t.get(idempotencyRef);
      if (idempSnap.exists) {
        const data = idempSnap.data();
        return {
          success: true,
          id: data?.journal_entry_id,
          amount: data?.amount,
          targetAllowance: data?.targetAllowance,
          currentAllowance: data?.currentAllowance,
          idempotent: true,
          message: "기존에 처리된 대손충당금 전표입니다.",
        };
      }

      await t.get(lockRef);
      await assertMonthOpen(adminDb, company_code, toKstDateString(), t);

      const journalQuery = companyRef.collection('JournalEntries').where('source', '==', 'BAD_DEBT_ALLOWANCE');
      const journalSnap = await t.get(journalQuery);

      // 이미 설정된 대손충당금 합계 계산 (source == 'BAD_DEBT_ALLOWANCE' 이고 status != 'REJECTED' 인 109 대변 합)
      let currentAllowance = 0;
      journalSnap.docs.forEach((doc: any) => {
        const data = doc.data();
        if (data.status !== 'REJECTED') {
          if (Array.isArray(data.lines)) {
            data.lines.forEach((l: any) => {
              if (l.account_code === '109') {
                currentAllowance += Number(l.credit || 0);
              }
            });
          } else {
            currentAllowance += Number(data.credit || data.total_amount || 0);
          }
        }
      });

      // 추가 설정액 = 목표액 - 기설정액
      const additionalAmount = targetAllowance - currentAllowance;
      if (additionalAmount <= 0) {
        return {
          conflict: true,
          targetAllowance,
          currentAllowance,
          additionalAmount,
        };
      }

      const roundedAmount = Math.round(additionalAmount);

      const journalData = {
        type: 'MANUAL',
        date: toKstDateString(),
        description: reason,
        total_amount: roundedAmount,
        lines: [
          { account_code: '835', account_name: '대손상각비', debit: roundedAmount, credit: 0 },
          { account_code: '109', account_name: '대손충당금', debit: 0, credit: roundedAmount },
        ],
        status: resolveEntryStatus(postingMode, 'AUTO'),
        source: 'BAD_DEBT_ALLOWANCE',
        created_by: uid,
        created_at: FieldValue.serverTimestamp(),
      };

      t.set(entryRef, journalData);
      t.set(idempotencyRef, {
        key: idempotencyKey,
        journal_entry_id: entryRef.id,
        amount: roundedAmount,
        targetAllowance,
        currentAllowance,
        created_at: FieldValue.serverTimestamp(),
        created_by: uid,
      });
      t.set(lockRef, {
        last_entry_id: entryRef.id,
        updated_at: FieldValue.serverTimestamp(),
      }, { merge: true });

      return {
        success: true,
        id: entryRef.id,
        amount: roundedAmount,
        targetAllowance,
        currentAllowance,
        message: "대손충당금 전표가 기안 등록되었습니다.",
      };
    });

    if (txResult.conflict) {
      return NextResponse.json({
        error: "추가로 설정할 대손충당금이 없습니다. (기설정 충당금 충족 또는 환입 대상 - 환입은 다음 단계에서 지원됩니다)",
        targetAllowance: txResult.targetAllowance,
        currentAllowance: txResult.currentAllowance,
        additionalAmount: txResult.additionalAmount,
      }, { status: 409 });
    }
    return NextResponse.json(txResult, { status: 200 });
  } catch (error: any) {
    if (error instanceof AccountingMonthLockedError || error?.code === 'ACCOUNTING_MONTH_LOCKED') {
      return NextResponse.json(
        { error: `${error.month || ''}은 회계 마감된 달입니다`, code: 'ACCOUNTING_MONTH_LOCKED' },
        { status: 409 }
      );
    }
    return apiError(error, "aging_journal_create_error");
  }
}
