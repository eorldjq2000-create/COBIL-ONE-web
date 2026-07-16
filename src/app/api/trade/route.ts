 import { NextResponse } from "next/server";
import { getAdminDb } from "@/lib/firebase-admin";
import { verifyFirebaseIdToken } from "@/lib/verify-firebase-token";
import { parseSwiftTag57Secure } from "@/lib/swift/swiftParser";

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
    const companyCode = userData.company_code;

    if (!companyCode) {
      return NextResponse.json({ error: "No company associated" }, { status: 400 });
    }

    const body = await request.json();
    const { action, payload } = body;

    const companyRef = adminDb.collection("Companies").doc(companyCode);

    switch (action) {
      case "PARSE_SWIFT_LC": {
        // [① SWIFT MT700/707 전문 파싱 및 57A/71B 중개수수료 교차 분석]
        const { swiftText } = payload;
        
        // 정규식 기반 SWIFT 주요 필드 검출
        const tag20 = swiftText.match(/:20:([^\n]+)/)?.[1]?.trim() || "N/A";
        const tag31D = swiftText.match(/:31D:([^\n]+)/)?.[1]?.trim() || "N/A";
        const tag44C = swiftText.match(/:44C:([^\n]+)/)?.[1]?.trim() || "N/A";
        const tag48 = swiftText.match(/:48:([^\n]+)/)?.[1]?.trim() || "N/A";
        const tag71B = swiftText.match(/:71B:([^\n]+)/)?.[1]?.trim() || "N/A";

        // [보완 2] ReDoS 방지를 위해 57A/D 태그는 안전한 커스텀 라인 파서 적용
        const parsedBank = parseSwiftTag57Secure(swiftText);

        let feeRiskAlert = "정상 경로";
        if (parsedBank.isVerified) {
          feeRiskAlert = `경고: 제2통지은행(${parsedBank.tag})이 지정되었습니다. \n지점 정보: \n${parsedBank.bankDetails}\n`;
          if (tag71B.includes("BEN") || tag71B.includes("OUR")) {
            feeRiskAlert += `수수료 조건(${tag71B})에 따라 수출자 또는 바이어에게 중개 수수료 리스크가 부과됩니다.`;
          }
        }

        return NextResponse.json({
          success: true,
          parsedData: {
            lcNumber: tag20,
            expiryDate: tag31D,
            lastShipmentDate: tag44C,
            presentationPeriod: tag48,
            advisingThroughBank: parsedBank.bankDetails,
            chargesRule: tag71B
          },
          feeRiskAlert
        });
      }
      case "VERIFY_CIF_INSURANCE": {
        // [② CIF/CIP 조건 하의 적하보험 110% 부보율 및 선적일 이전 보험 효력 개시일 검증]
        const { invoiceAmount, insuranceAmount, onboardDate, coverEffectiveDate } = payload;

        const inv = Number(invoiceAmount);
        const ins = Number(insuranceAmount);
        
        // 최소 110% 부보 가이드 검증 (UCP 600 제28조 f항 ii호)
        const requiredIns = inv * 1.1;
        const isRatioValid = ins >= requiredIns;

        // 보험 개시일 선적일 대조 (UCP 600 제28조 e항: 보험 개시일은 선적일보다 늦어서는 안 됨)
        const onboardTime = new Date(onboardDate).getTime();
        const effectiveTime = new Date(coverEffectiveDate).getTime();
        const isDateValid = effectiveTime <= onboardTime;

        return NextResponse.json({
          success: isRatioValid && isDateValid,
          isRatioValid,
          requiredInsurance: requiredIns,
          isDateValid,
          errorMsg: !isRatioValid ? `보험 금액 미달: 최소 CIF 가액의 110%(${requiredIns} USD) 이상 부보되어야 하나 현재 ${ins} USD 입니다.` : 
                    (!isDateValid ? `보험 효력 역전: 보험 개시일(${coverEffectiveDate})이 선적일(${onboardDate})보다 늦어 매입 지급 거절 사유에 해당합니다.` : "")
        });
      }

      default:
        return NextResponse.json({ error: "Unsupported Trade action" }, { status: 400 });
    }

  } catch (error: any) {
    console.error("Trade API Gate error:", error);
    return NextResponse.json({ error: error.message || "무역 서버 처리 오류 발생" }, { status: 500 });
  }
}
