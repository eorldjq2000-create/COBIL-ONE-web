import { NextResponse } from "next/server";
import { getAdminDb } from "@/lib/firebase-admin";
import { verifyFirebaseIdToken } from "@/lib/verify-firebase-token";

export async function POST(request: Request) {
  try {
    const authHeader = request.headers.get("Authorization");
    if (!authHeader?.startsWith("Bearer ")) {
      return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
    }

    const token = authHeader.split("Bearer ")[1];
    const projectId = process.env.FIREBASE_PROJECT_ID || process.env.NEXT_PUBLIC_FIREBASE_PROJECT_ID || "";
    
    let decodedToken;
    try {
      decodedToken = await verifyFirebaseIdToken(token, projectId);
    } catch (e) {
      return NextResponse.json({ error: "Invalid token" }, { status: 401 });
    }

    const uid = decodedToken.uid;
    const adminDb = getAdminDb();
    
    const userDoc = await adminDb.collection("Users").doc(uid).get();
    if (!userDoc.exists) {
      return NextResponse.json({ error: "User not found" }, { status: 404 });
    }
    const userData = userDoc.data()!;
    const company_code = userData.company_code;

    if (!company_code) {
      return NextResponse.json({ error: "No company associated" }, { status: 400 });
    }

    const body = await request.json();
    const { payload } = body;

    const companyRef = adminDb.collection("Companies").doc(company_code);

    // 1. 수금 기록(Collections) 저장
    const collectionRef = companyRef.collection("Collections").doc();
    const collectionData: any = {
      client: payload.client,
      amount: Number(payload.amount),
      date: payload.date,
      method: payload.method,
      memo: payload.memo,
      created_by: uid,
      creator_name: userData.user_name || "관리자",
      created_at: new Date().toISOString()
    };

    // 2. 외환 결제 시 외환차손익(FX Realized Gain/Loss) 자동 연산 및 전표(JournalEntries) 발행
    if (payload.foreign_amount && payload.booking_rate && payload.settlement_rate) {
      const { calculateFxGainLoss } = await import('@/lib/finance/fxGainLossCalculator');
      const fxResult = calculateFxGainLoss({
        currency: payload.currency || 'USD',
        foreignAmount: Number(payload.foreign_amount),
        bookingRate: Number(payload.booking_rate),
        settlementRate: Number(payload.settlement_rate),
        transactionType: payload.transaction_type || 'SALES_RECEIVABLE'
      });

      collectionData.fx_result = fxResult;

      if (fxResult.fxType !== 'EVEN') {
        const journalRef = companyRef.collection("JournalEntries").doc();
        await journalRef.set({
          date: payload.date || new Date().toISOString().slice(0, 10),
          description: `[외환차손익 자동전표] ${payload.client || ''} (${fxResult.description})`,
          account_code: fxResult.fxAccountCode, // '9100' (외환차익), '9400' (외환차손)
          account_name: fxResult.fxAccountName,
          debit: fxResult.fxType === 'FX_LOSS' ? Math.abs(fxResult.fxDiffKrw) : 0,
          credit: fxResult.fxType === 'FX_GAIN' ? Math.abs(fxResult.fxDiffKrw) : 0,
          currency: payload.currency || 'USD',
          foreign_amount: Number(payload.foreign_amount),
          booking_rate: Number(payload.booking_rate),
          settlement_rate: Number(payload.settlement_rate),
          created_at: new Date().toISOString(),
          created_by: uid
        });
        collectionData.journal_entry_id = journalRef.id;
      }
    }

    await collectionRef.set(collectionData);

    // 3. clientReceivables 수금 상태 업데이트 (PAID / PARTIAL)
    if (payload.receivable_id) {
      const recRef = companyRef.collection("clientReceivables").doc(payload.receivable_id);
      const recSnap = await recRef.get();
      if (recSnap.exists) {
        const recData = recSnap.data()!;
        const newCollected = Number(recData.totalCollected || 0) + Number(payload.amount);
        const totalSales = Number(recData.totalSales || recData.amount || 0);
        const isPaid = newCollected >= totalSales;

        await recRef.set({
          totalCollected: newCollected,
          receivable: Math.max(0, totalSales - newCollected),
          status: isPaid ? 'PAID' : 'PARTIAL',
          last_collected_at: new Date().toISOString()
        }, { merge: true });
      }
    }

    return NextResponse.json({ success: true, docId: collectionRef.id });

  } catch (error: any) {
    console.error("Collections API error:", error);
    return NextResponse.json({ error: error.message || "수금 처리 중 오류 발생" }, { status: 500 });
  }
}
