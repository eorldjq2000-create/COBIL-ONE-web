import { NextRequest, NextResponse } from "next/server";
import { adminDb } from "@/lib/firebaseAdmin";
import { FieldValue } from 'firebase-admin/firestore';
import { verifyUser } from "@/lib/api-auth";
import { actorBranchUid } from "@/lib/branch/docBranch";

export async function POST(req: NextRequest) {
  try {
    const auth = await verifyUser(req);
    if (auth.error || !auth.uid || !auth.userData) {
      return NextResponse.json({ success: false, error: auth.error || 'Unauthorized' }, { status: auth.status || 401 });
    }
    const uid = auth.uid;
    const userProfile = auth.userData;

    const body = await req.json();
    // eslint-disable-next-line no-restricted-syntax -- payload body key fallback compatibility for clients sending companyCode
    const company_code = body.company_code || body.companyCode;
    const { item, qty, orderClient, managerName } = body;

    if (!company_code || !item || !qty) {
      return NextResponse.json({ success: false, error: "Missing required fields" }, { status: 400 });
    }

    if (userProfile?.company_code !== company_code) {
      return NextResponse.json({ success: false, error: "Forbidden: Company code mismatch" }, { status: 403 });
    }

    const docRef = adminDb.collection("Companies").doc(company_code).collection("OrderRequests").doc();
    const branchUid = actorBranchUid(userProfile);
    await docRef.set({
      company_code,
      item_id: item.item_id,
      item_name: item.item_name,
      sku_code: item.sku_code || null,
      quantity: qty,
      unit: item.unit || "개",
      client_name: orderClient || null,
      manager_name: managerName || null,
      status: "PENDING",
      created_at: FieldValue.serverTimestamp(),
      created_by: uid || null,
      branch_uid: branchUid,
    });

    return NextResponse.json({ success: true, message: "Order request created successfully", id: docRef.id }, { status: 200 });
  } catch (error: any) {
    console.error("Order Request Error:", error);
    return NextResponse.json({ success: false, error: "주문 요청 처리 중 오류가 발생했습니다." }, { status: 500 });
  }
}
