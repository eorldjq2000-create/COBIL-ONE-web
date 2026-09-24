import { apiError } from '@/lib/apiErrorResponse';
import { NextRequest, NextResponse } from "next/server";
import { verifyUser } from "@/lib/api-auth";
import { getAdminDb } from "@/lib/firebase-admin";
import { isAllowedOrigin } from "@/lib/security/originGuard";
import { checkWritePermission } from "@/utils/permissions";

const ALLOWED_COLLECTIONS: Record<string, string> = {
  sales_order: "SalesOrders",
  SalesOrders: "SalesOrders",
  collection: "Collections",
  Collections: "Collections",
};

export async function DELETE(request: NextRequest) {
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
    const userData = authResult.userData;
    const company_code = userData.company_code;

    if (!uid || !company_code) {
      return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
    }

    const adminDb = getAdminDb();

    // 1. 서버 권한 검증: 대표(master/admin) 또는 영업 쓰기 권한(canWriteSales)만 허용
    const isMasterOrAdmin = userData.role === 'master' || userData.role === 'admin';
    const canWrite = isMasterOrAdmin || await checkWritePermission(uid, company_code, 'canWriteSales', adminDb);
    if (!canWrite) {
      return NextResponse.json({ error: "영업 내역 삭제 권한이 없습니다." }, { status: 403 });
    }

    const { searchParams } = new URL(request.url);
    let type = searchParams.get("type");
    let id = searchParams.get("id");

    if (!type || !id) {
      const body = await request.json().catch(() => ({}));
      type = type || body.type;
      id = id || body.id;
    }

    if (!type || !id) {
      return NextResponse.json({ error: "삭제 대상과 ID를 모두 지정해야 합니다." }, { status: 400 });
    }

    // 2. 삭제 대상 컬렉션 허용목록(SalesOrders, Collections)만 허용 (목록 밖 컬렉션 -> 400)
    const collectionName = ALLOWED_COLLECTIONS[type];
    if (!collectionName) {
      return NextResponse.json({ error: "허용되지 않은 삭제 대상 컬렉션입니다." }, { status: 400 });
    }

    const docRef = adminDb.collection("Companies").doc(company_code).collection(collectionName).doc(id);
    const docSnap = await docRef.get();
    if (!docSnap.exists) {
      return NextResponse.json({ error: "삭제할 문서를 찾을 수 없습니다." }, { status: 404 });
    }

    // 3. 승인된(APPROVED 이후) 수주·수금은 삭제 금지 (409) — 취소 처리 안내
    const docData = docSnap.data() || {};
    const status = String(docData.status || '').toUpperCase();
    const isApproved =
      status === 'APPROVED' ||
      status === 'WAITING_SHIPMENT' ||
      status === 'WAITING_PURCHASE' ||
      status === 'SHIPPED' ||
      status === 'COMPLETED' ||
      docData.is_approved === true;

    if (isApproved) {
      return NextResponse.json(
        { error: "승인된 내역은 삭제할 수 없습니다. 취소 처리를 이용해주세요." },
        { status: 409 }
      );
    }

    await docRef.delete();

    return NextResponse.json({ success: true, message: "성공적으로 삭제되었습니다." }, { status: 200 });
  } catch (error: any) {
    return apiError(error, "sales_delete_error");
  }
}
