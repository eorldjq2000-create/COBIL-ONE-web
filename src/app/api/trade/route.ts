import { apiError } from '@/lib/apiErrorResponse';
import { NextRequest, NextResponse } from "next/server";
import { getAdminDb } from "@/lib/firebase-admin";
import { verifyUser } from "@/lib/api-auth";
import { parseSwiftTag57Secure, parseSwiftTagsSecure } from "@/lib/swift/swiftParser";

export async function POST(request: NextRequest) {
  try {
    const auth = await verifyUser(request);
    if (auth.error || !auth.uid || !auth.userData) {
      return NextResponse.json({ error: auth.error || 'Unauthorized' }, { status: auth.status || 401 });
    }

    const adminDb = getAdminDb();
    const userData = auth.userData;
    const company_code = userData.company_code;

    if (!company_code) {
      return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
    }

    const body = await request.json();
    const { action, payload } = body;

    const companyRef = adminDb.collection("Companies").doc(company_code);

    switch (action) {
      case "PARSE_SWIFT_LC": {
        // [① SWIFT MT700/707 전문 파싱 및 57A/71B 중개수수료 교차 분석]
        const { swiftText } = payload;
        
        // [보완 2] ReDoS 방지를 위해 정규식을 버리고 순수 JS 문자열 파서 적용
        const tags = parseSwiftTagsSecure(swiftText, ["20", "31D", "44C", "48", "71B"]);
        const tag20 = tags["20"];
        const tag31D = tags["31D"];
        const tag44C = tags["44C"];
        const tag48 = tags["48"];
        const tag71B = tags["71B"];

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
        const requiredIns = Math.round(inv * 110) / 100;
        const isRatioValid = Math.round(ins * 100) >= Math.round(inv * 110);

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
    return apiError(error);
  }
}
