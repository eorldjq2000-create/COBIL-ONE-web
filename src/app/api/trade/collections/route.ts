import { apiError } from '@/lib/apiErrorResponse';
import { NextRequest, NextResponse } from "next/server";
import { getAdminDb } from "@/lib/firebase-admin";
import { verifyUser } from "@/lib/api-auth";
import { calculateFxGainLoss } from '@/lib/finance/fxGainLossCalculator';
import { toKstDateString } from '@/lib/kst';

export async function POST(request: NextRequest) {
  try {
    const auth = await verifyUser(request);
    if (auth.error || !auth.uid || !auth.userData) {
      return NextResponse.json({ error: auth.error || 'Unauthorized' }, { status: auth.status || 401 });
    }

    const uid = auth.uid;
    const adminDb = getAdminDb();
    const userData = auth.userData;
    const company_code = userData.company_code;

    if (!company_code) {
      return NextResponse.json({ error: "No company associated" }, { status: 400 });
    }

    const body = await request.json();
    const { payload } = body;
    if (!payload) {
      return NextResponse.json({ error: "Payload is required" }, { status: 400 });
    }

    const companyRef = adminDb.collection("Companies").doc(company_code);
    const batch = adminDb.batch();

    // 1. 수금 기록(Collections) 준비
    const collectionRef = companyRef.collection("Collections").doc();
    const collectionData: any = {
      client: payload.client,
      amount: Number(payload.amount),
      date: payload.date || toKstDateString(),
      method: payload.method,
      memo: payload.memo,
      created_by: uid,
      creator_name: userData.user_name || "관리자",
      created_at: new Date().toISOString()
    };

    let journalRef: any = null;

    // 2. 외환 결제 시 외환차손익 자동 연산 및 양변 전표(JournalEntries) 발행
    if (payload.foreign_amount && payload.booking_rate && payload.settlement_rate) {
      const transactionType = payload.transaction_type || 'SALES_RECEIVABLE';
      const fxResult = calculateFxGainLoss({
        currency: payload.currency || 'USD',
        foreignAmount: Number(payload.foreign_amount),
        bookingRate: Number(payload.booking_rate),
        settlementRate: Number(payload.settlement_rate),
        transactionType
      });

      collectionData.fx_result = fxResult;

      const { bookingAmountKrw, settlementAmountKrw, fxDiffKrw, fxType } = fxResult;
      const absDiff = Math.abs(fxDiffKrw);
      const lines: any[] = [];
      let totalAmount = 0;

      if (transactionType === 'SALES_RECEIVABLE') {
        // 매출채권 입금: 차변 103 결제원화 / 대변 108 수주원화
        if (fxType === 'FX_GAIN') {
          totalAmount = settlementAmountKrw;
          lines.push(
            { account_code: '103', account_name: '보통예금', debit: settlementAmountKrw, credit: 0 },
            { account_code: '108', account_name: '외상매출금', debit: 0, credit: bookingAmountKrw },
            { account_code: '907', account_name: '외환차익', debit: 0, credit: absDiff }
          );
        } else if (fxType === 'FX_LOSS') {
          totalAmount = bookingAmountKrw;
          lines.push(
            { account_code: '103', account_name: '보통예금', debit: settlementAmountKrw, credit: 0 },
            { account_code: '952', account_name: '외환차손', debit: absDiff, credit: 0 },
            { account_code: '108', account_name: '외상매출금', debit: 0, credit: bookingAmountKrw }
          );
        } else {
          // EVEN
          totalAmount = settlementAmountKrw;
          lines.push(
            { account_code: '103', account_name: '보통예금', debit: settlementAmountKrw, credit: 0 },
            { account_code: '108', account_name: '외상매출금', debit: 0, credit: bookingAmountKrw }
          );
        }
      } else {
        // 매입채무 결제 (PURCHASE_PAYABLE): 차변 251 발주원화 / 대변 103 결제원화
        if (fxType === 'FX_GAIN') {
          totalAmount = bookingAmountKrw;
          lines.push(
            { account_code: '251', account_name: '외상매입금', debit: bookingAmountKrw, credit: 0 },
            { account_code: '103', account_name: '보통예금', debit: 0, credit: settlementAmountKrw },
            { account_code: '907', account_name: '외환차익', debit: 0, credit: absDiff }
          );
        } else if (fxType === 'FX_LOSS') {
          totalAmount = settlementAmountKrw;
          lines.push(
            { account_code: '251', account_name: '외상매입금', debit: bookingAmountKrw, credit: 0 },
            { account_code: '952', account_name: '외환차손', debit: absDiff, credit: 0 },
            { account_code: '103', account_name: '보통예금', debit: 0, credit: settlementAmountKrw }
          );
        } else {
          // EVEN
          totalAmount = bookingAmountKrw;
          lines.push(
            { account_code: '251', account_name: '외상매입금', debit: bookingAmountKrw, credit: 0 },
            { account_code: '103', account_name: '보통예금', debit: 0, credit: settlementAmountKrw }
          );
        }
      }

      const sumDebit = lines.reduce((acc, l) => acc + l.debit, 0);
      const sumCredit = lines.reduce((acc, l) => acc + l.credit, 0);
      if (sumDebit !== sumCredit || sumDebit !== totalAmount || totalAmount <= 0) {
        return NextResponse.json({ error: '전표 차대 불일치 또는 금액 오류입니다.' }, { status: 400 });
      }

      journalRef = companyRef.collection("JournalEntries").doc();
      const journalData = {
        type: 'MANUAL',
        date: payload.date || toKstDateString(),
        description: `[외환차손익 자동전표] ${payload.client || ''} (${fxResult.description})`,
        total_amount: totalAmount,
        lines,
        status: 'DRAFT',
        source: 'FX_SETTLEMENT',
        currency: payload.currency || 'USD',
        foreign_amount: Number(payload.foreign_amount),
        booking_rate: Number(payload.booking_rate),
        settlement_rate: Number(payload.settlement_rate),
        created_at: new Date().toISOString(),
        created_by: uid
      };

      collectionData.journal_entry_id = journalRef.id;
      batch.set(journalRef, journalData);
    }

    batch.set(collectionRef, collectionData);

    // 3. clientReceivables 수금 상태 업데이트 (PAID / PARTIAL)
    if (payload.receivable_id) {
      const recRef = companyRef.collection("clientReceivables").doc(payload.receivable_id);
      const recSnap = await recRef.get();
      if (recSnap.exists) {
        const recData = recSnap.data()!;
        const newCollected = Number(recData.totalCollected || 0) + Number(payload.amount);
        const totalSales = Number(recData.totalSales || recData.amount || 0);
        const isPaid = newCollected >= totalSales;

        batch.set(recRef, {
          totalCollected: newCollected,
          receivable: Math.max(0, totalSales - newCollected),
          status: isPaid ? 'PAID' : 'PARTIAL',
          last_collected_at: new Date().toISOString()
        }, { merge: true });
      }
    }

    // 수금 기록과 전표를 한 batch 로 원자적 커밋
    await batch.commit();

    return NextResponse.json({ success: true, docId: collectionRef.id, journal_entry_id: journalRef?.id });

  } catch (error: any) {
    return apiError(error);
  }
}
