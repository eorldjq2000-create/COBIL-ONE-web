import { apiError } from '@/lib/apiErrorResponse';
import { NextRequest, NextResponse } from "next/server";
import { getAdminDb } from "@/lib/firebase-admin";
import { verifyUser } from "@/lib/api-auth";
import { checkWritePermission } from "@/utils/permissions";

export async function POST(request: NextRequest) {
  try {
    const auth = await verifyUser(request);
    if (auth.error || !auth.uid || !auth.userData) {
      return NextResponse.json({ error: auth.error || 'Unauthorized' }, { status: auth.status || 401 });
    }

    const userData = auth.userData;
    const company_code = userData.company_code;
    if (!company_code) return NextResponse.json({ error: "No company associated" }, { status: 400 });

    const adminDb = getAdminDb();

    // 1. 서버 권한 검증: 대표(master/admin) 또는 canApproveOrders 권한자만
    const isMasterOrAdmin = userData.role === 'master' || userData.role === 'admin';
    const canApprove = isMasterOrAdmin || await checkWritePermission(auth.uid, company_code, 'canApproveOrders', adminDb);
    if (!canApprove) {
      return NextResponse.json({ error: "주문 승인 권한이 없습니다." }, { status: 403 });
    }

    const body = await request.json();
    const { orderId, approve } = body;
    
    if (!orderId) return NextResponse.json({ error: "Missing order ID" }, { status: 400 });

    // 2. 대상 수주 문서 조회 (Orders 컬렉션만 대상)
    const orderRef = adminDb.collection("Companies").doc(company_code).collection("Orders").doc(orderId);
    const orderSnap = await orderRef.get();

    if (!orderSnap.exists) {
      return NextResponse.json({ error: "주문을 찾을 수 없습니다." }, { status: 404 });
    }

    // 3. 상태 검증: 상태가 대기(PENDING, PENDING_PRICE_APPROVAL)일 때만 허용
    const orderData = orderSnap.data() || {};
    const currentStatus = orderData.status;
    if (currentStatus !== 'PENDING' && currentStatus !== 'PENDING_PRICE_APPROVAL') {
      return NextResponse.json(
        { error: `대기 상태의 주문만 승인 또는 반려할 수 있습니다. (현재 상태: ${currentStatus})` },
        { status: 409 }
      );
    }

    await orderRef.update({
      status: approve ? 'APPROVED' : 'REJECTED',
      approved_at: new Date(),
      approved_by: auth.uid
    });

    return NextResponse.json({ success: true });
  } catch (error: any) {
    return apiError(error);
  }
}
