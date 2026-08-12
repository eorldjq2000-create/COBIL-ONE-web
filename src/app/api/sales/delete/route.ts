import { NextRequest, NextResponse } from "next/server";
import { verifyUser } from "@/lib/api-auth";
import { getAdminDb } from "@/lib/firebase-admin";

export async function DELETE(request: NextRequest) {
  try {
    const origin = request.headers.get("origin") || request.headers.get("referer");
    const siteUrl = process.env.NEXT_PUBLIC_SITE_URL || "http://localhost:3000";
    
    // CSRF Protection
    if (origin && !origin.startsWith(siteUrl) && !origin.includes("cobil.kr") && !origin.includes("localhost")) {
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

    const { searchParams } = new URL(request.url);
    let type = searchParams.get("type");
    let id = searchParams.get("id");

    if (!type || !id) {
      // Body fallback
      const body = await request.json().catch(() => ({}));
      type = type || body.type;
      id = id || body.id;
    }

    if (!type || !id || (type !== "collection" && type !== "sales_order")) {
      return NextResponse.json({ error: "잘못된 삭제 파라미터입니다." }, { status: 400 });
    }

    const collectionName = type === "collection" ? "Collections" : "SalesOrders";
    const adminDb = getAdminDb();
    
    await adminDb.collection("Companies").doc(company_code).collection(collectionName).doc(id).delete();

    return NextResponse.json({ success: true, message: "성공적으로 삭제되었습니다." }, { status: 200 });
  } catch (error) {
    console.error("Sales Delete API Error:", error);
    return NextResponse.json({ error: "시스템 처리 중 오류가 발생했습니다. (Err-500)" }, { status: 500 });
  }
}
