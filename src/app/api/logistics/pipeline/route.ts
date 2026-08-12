import { NextRequest, NextResponse } from "next/server";
import { verifyUser } from "@/lib/api-auth";
import { getAdminDb } from "@/lib/firebase-admin";
import { FieldValue } from "firebase-admin/firestore";

export async function POST(request: NextRequest) {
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

    const body = await request.json();
    const { action } = body;

    const adminDb = getAdminDb();

    if (action === "ship") {
      const { orderId } = body;
      if (!orderId) {
        return NextResponse.json({ error: "orderId가 필요합니다." }, { status: 400 });
      }

      const orderRef = adminDb.collection("Companies").doc(company_code).collection("Orders").doc(orderId);
      await orderRef.update({
        status: "SHIPPED",
        shipped_at: FieldValue.serverTimestamp()
      });

      return NextResponse.json({ success: true, message: "출하 완료 처리되었습니다." }, { status: 200 });
    }

    if (action === "receipt") {
      const { poId, productId, passedQty, failedQty } = body;
      if (!poId || !productId || typeof passedQty !== "number" || typeof failedQty !== "number") {
        return NextResponse.json({ error: "필수 요청 파라미터가 누락되었습니다." }, { status: 400 });
      }

      await adminDb.runTransaction(async (transaction) => {
        const poRef = adminDb.collection("Companies").doc(company_code).collection("PurchaseOrders").doc(poId);
        const invRef = adminDb.collection("Companies").doc(company_code).collection("Inventory_Lists").doc(productId);

        const poDoc = await transaction.get(poRef);
        if (!poDoc.exists) {
          throw new Error("PO_NOT_FOUND");
        }

        // 1. Update inventory
        transaction.update(invRef, {
          quantity: FieldValue.increment(passedQty)
        });

        // 2. Update PO status
        transaction.update(poRef, {
          status: "INSPECTED",
          received_quantity: FieldValue.increment(passedQty + failedQty),
          inspected_at: FieldValue.serverTimestamp(),
          defect_quantity: FieldValue.increment(failedQty)
        });
      });

      return NextResponse.json({ success: true, message: "입고 및 검수가 성공적으로 재고에 반영되었습니다." }, { status: 200 });
    }

    return NextResponse.json({ error: "Invalid action" }, { status: 400 });
  } catch (error: any) {
    console.error("Logistics Pipeline API Error:", error);
    if (error.message === "PO_NOT_FOUND") {
      return NextResponse.json({ error: "해당 발주서를 찾을 수 없습니다." }, { status: 404 });
    }
    return NextResponse.json({ error: "시스템 처리 중 오류가 발생했습니다. (Err-500)" }, { status: 500 });
  }
}
