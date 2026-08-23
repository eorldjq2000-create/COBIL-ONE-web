import { apiError } from "@/lib/apiErrorResponse";
import { NextRequest, NextResponse } from "next/server";
import { getAdminDb } from "@/lib/firebase-admin";
import { verifyFirebaseIdToken } from "@/lib/verify-firebase-token";
import Big from "big.js";
import { calculateDepreciation } from "@/lib/finance/depreciationCalculator";

export const dynamic = "force-dynamic";

export async function POST(request: NextRequest) {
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
    const { action, payload } = body;

    const companyRef = adminDb.collection("Companies").doc(company_code);

    switch (action) {
      case "DEPRECIATE_DOUBLE_CHECK": {
        // [① big.js 백엔드 이중 대사 검증 - 정액법 & 정률법 지원]
        const { cost, salvage, life, currentYear, bookValuePrev, clientCalculated, method = 'DECLINING_BALANCE' } = payload;
        
        const result = calculateDepreciation({
          cost: Number(cost),
          salvage: Number(salvage || 0),
          life: Number(life || 5),
          currentYear: Number(currentYear || 1),
          bookValuePrev: Number(bookValuePrev || cost),
          method: method as any
        });

        const serverCalculated = result.depreciationAmount;

        // 프런트 가공 단수 노이즈에 의한 장부 오차 차단
        if (serverCalculated !== clientCalculated) {
          return NextResponse.json({ 
            success: false, 
            error: `정합성 오류: 프런트 계산값(${clientCalculated})과 백엔드 검증값(${serverCalculated})이 일치하지 않습니다.` 
          }, { status: 400 });
        }

        // 정상 완료 시 Outbox 패턴 기반 비동기 적재
        const outboxRef = companyRef.collection("TransactionalOutbox").doc();
        await outboxRef.set({
          event_type: "DEPRECIATION_COMMITTED",
          payload: { ...payload, serverCalculated, method: result.method },
          status: "PENDING",
          created_at: new Date().toISOString()
        });

        // 감가상각 전표 자동 전기 (General Ledger Posting 연동)
        const entryRef = companyRef.collection("JournalEntries").doc();
        await entryRef.set({
          date: new Date().toISOString().slice(0, 10),
          description: `법인 자산 감가상각(${result.method === 'STRAIGHT_LINE' ? '정액법' : '정률법'}) 대사 승인 자동 전기 (${currentYear}년차)`,
          debit: serverCalculated,
          credit: 0,
          account_code: "888",
          account_title: "감가상각비(판관비)",
          voucher_type: "결산",
          status: "DRAFT",
          created_at: new Date().toISOString()
        });

        return NextResponse.json({ success: true, verifiedAmount: serverCalculated, method: result.method });
      }

      case "PROCESS_IFRS18_CLASSIFY": {
        const { transactionData, relationType } = payload;
        let category = "OPERATING";
        if (relationType === "Associate" || relationType === "Joint_Venture") {
          category = "INVESTMENT";
        } else if (transactionData.is_financing_activity) {
          category = "FINANCING";
        }

        const entryRef = companyRef.collection("JournalEntries").doc();
        await entryRef.set({
          ...transactionData,
          ifrs18_category: category,
          created_at: new Date().toISOString()
        });

        return NextResponse.json({ success: true, assignedCategory: category });
      }

      case "CALC_TAX_PENALTY": {
        const { unpaidTax, delayDays } = payload;
        const tax = new Big(unpaidTax);
        const limit = tax.times(new Big("0.10"));
        const baseRate = new Big("0.03");
        const dailyRate = new Big(delayDays).times(new Big("0.00022"));
        const rawPenalty = tax.times(baseRate.plus(dailyRate));
        const finalPenalty = rawPenalty.gt(limit) ? limit : rawPenalty;

        return NextResponse.json({ 
          success: true, 
          unpaidTax,
          delayDays,
          penaltyAmount: parseFloat(finalPenalty.toFixed(0)),
          isMaxed: rawPenalty.gt(limit)
        });
      }

      default:
        return NextResponse.json({ error: "Unsupported finance action" }, { status: 400 });
    }
  } catch (error: any) {
    return apiError(error);
  }
}
