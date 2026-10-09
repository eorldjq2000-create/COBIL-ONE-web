import { apiError } from '@/lib/apiErrorResponse';
import { NextRequest, NextResponse } from "next/server";
import { verifyUser } from "@/lib/api-auth";
import { getAdminDb } from "@/lib/firebase-admin";
import { getTenantCarrierKey } from "@/lib/scm/carriers/config";
import { trackDhlShipment } from "@/lib/scm/carriers/dhl";
import { trackFedexShipment } from "@/lib/scm/carriers/fedex";

export async function GET(request: NextRequest) {
  try {
    const authResult = await verifyUser(request);
    if (authResult.error) {
      return NextResponse.json({ error: authResult.error }, { status: authResult.status || 401 });
    }
    if (!authResult.uid || !authResult.userData?.company_code) {
      return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
    }
    const company_code = authResult.userData.company_code;

    const { searchParams } = new URL(request.url);
    const carrierParam = searchParams.get("carrier") || "CJ";
    const trackingNumber = searchParams.get("tracking_number");

    if (!trackingNumber) {
      return NextResponse.json({ error: "tracking_number is required" }, { status: 400 });
    }

    const carrierUpper = carrierParam.toUpperCase();
    const adminDb = getAdminDb();

    if (carrierUpper === "DHL" || carrierUpper === "FEDEX") {
      const carrierCode = carrierUpper.toLowerCase() as "dhl" | "fedex";
      const tenantKey = await getTenantCarrierKey(company_code, carrierCode, adminDb);
      const effectiveKey = tenantKey || (carrierUpper === "DHL" ? process.env.DHL_API_KEY : process.env.FEDEX_API_KEY) || "";

      if (!effectiveKey) {
        return NextResponse.json({
          success: true,
          manualMode: true,
          connected: false,
          message: `관리자가 ${carrierUpper} API를 연결하면 여기서 바로 실시간 조회할 수 있습니다. 지금은 공식 조회 페이지에서 확인해 주세요.`
        });
      }

      let result;
      if (carrierUpper === "DHL") {
        result = await trackDhlShipment(trackingNumber, effectiveKey);
      } else {
        result = await trackFedexShipment(trackingNumber, effectiveKey);
      }

      return NextResponse.json({
        success: true,
        tracking: result,
        connected: result.status !== "NOT_CONNECTED",
      });
    }

    const contractSnap = await adminDb
      .collection('Companies')
      .doc(company_code)
      .collection('CarrierContracts')
      .doc(carrierUpper)
      .get();

    const contract = contractSnap.exists ? contractSnap.data() : null;
    const isApproved = Boolean(contract && contract.active === true && contract.approval === 'APPROVED');

    const statusText = isApproved
      ? "송장 발행이 연결되었습니다. 배송 상태는 송장 창의 [지금 조회]로 확인하세요"
      : "국내 택배 실시간 조회가 연결되지 않았습니다. 관리자 설정에서 배송조회 키를 등록하면 조회됩니다.";

    const now = new Date().toISOString();
    return NextResponse.json({
      success: true,
      tracking: {
        carrier: carrierUpper === "CJ" ? "CJ대한통운" : "우체국택배",
        trackingNumber,
        status: "NOT_CONNECTED",
        statusText,
        location: "",
        updated_at: now,
      },
      connected: false,
    });
  } catch (error: any) {
    return apiError(error);
  }
}
