 import { NextResponse } from "next/server";
import { getAdminDb } from "@/lib/firebase-admin";
import { verifyFirebaseIdToken } from "@/lib/verify-firebase-token";
import Big from "big.js";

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
    const { action, payload } = body;

    const companyRef = adminDb.collection("Companies").doc(company_code);

    switch (action) {
      case "DEPRECIATE_DOUBLE_CHECK": {
        // [① big.js 백엔드 이중 대사 검증]
        const { cost, salvage, life, currentYear, bookValuePrev, clientCalculated } = payload;
        
        const Bt_1 = new Big(bookValuePrev);
        let rate = new Big("0.451"); // 표준 5년

        if (life !== 5 && cost > 0 && salvage > 0) {
          const salvageRatio = new Big(salvage).div(new Big(cost));
          const base = parseFloat(salvageRatio.toString());
          const rawRate = 1 - Math.pow(base, 1 / life);
          rate = new Big(rawRate.toFixed(8));
        }

        let dep;
        if (currentYear === life) {
          dep = Bt_1.minus(1000);
        } else {
          dep = Bt_1.times(rate);
        }

        const serverCalculated = parseFloat(dep.toFixed(0));

        // 프런트 가공 단수 노이즈에 의한 장부 오차 차단
        if (serverCalculated !== clientCalculated) {
          return NextResponse.json({ 
            success: false, 
            error: `정합성 오류: 프런트 계산값(${clientCalculated})과 백엔드 검증값(${serverCalculated})이 일치하지 않습니다.` 
          }, { status: 400 });
        }        // 정상 완료 시 Outbox 패턴 기반 비동기 적재
        const outboxRef = companyRef.collection("TransactionalOutbox").doc();
        await outboxRef.set({
          event_type: "DEPRECIATION_COMMITTED",
          payload: { ...payload, serverCalculated },
          status: "PENDING",
          created_at: new Date().toISOString()
        });

        // [보완 9] 감가상각 전표 자동 전기 (General Ledger Posting 연동)
        const entryRef = companyRef.collection("JournalEntries").doc();
        await entryRef.set({
          date: new Date().toISOString().slice(0, 10),
          description: `법인 자산 감가상각 대사 승인 자동 전기 (${currentYear}년차)`,
          debit: serverCalculated, // 상각 비용 차변 기입
          credit: 0,
          account_code: "888", // 감가상각비 판관비 계정 코드
          status: "DRAFT", // 미결 상태 (CFO/CPA 승인 대기)
          created_at: new Date().toISOString()
        });
        return NextResponse.json({ success: true, verifiedAmount: serverCalculated });
      }

      case "PROCESS_IFRS18_CLASSIFY": {
        // [③ IFRS 18 지분법 관계기업 투자 손익 투자범주 강제 격리]
        const { transactionData, relationType } = payload;
        
        let category = "OPERATING"; // 기본 영업
        if (relationType === "Associate" || relationType === "Joint_Venture") {
          // 관계기업 및 공동기업 손익은 무조건 투자 범주로 격리 분류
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
        // [④ 원천세 납부지연가산세 10% 한도 연산]
        const { unpaidTax, delayDays } = payload;
        
        const tax = new Big(unpaidTax);
        const limit = tax.times(new Big("0.10")); // 최대 10%
        
        // 3% + (지연일수 * 2.2 / 10,000)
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
    console.error("Finance API Gate error:", error);
    return NextResponse.json({ error: error.message || "금융 서버 처리 중 오류 발생" }, { status: 500 });
  }
}
