import { NextResponse } from "next/server";
import { getAdminDb } from "@/lib/firebase-admin";
import { verifyFirebaseIdToken } from "@/lib/verify-firebase-token";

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
    const { payload } = body;

    const companyRef = adminDb.collection("Companies").doc(companyCode);

    const salesOrderRef = companyRef.collection("SalesOrders").doc();
    await salesOrderRef.set({
      client: payload.client,
      title: payload.title,
      amount: Number(payload.amount),
      memo: payload.memo,
      type: payload.type,
      branch_id: payload.branch_id || "본사",
      status: "ORDER",
      created_by: uid,
      creator_name: userData.user_name || "직원",
      created_at: new Date().toISOString()
    });

    return NextResponse.json({ success: true, docId: salesOrderRef.id });

  } catch (error: any) {
    console.error("SalesOrders API error:", error);
    return NextResponse.json({ error: error.message || "영업 주문 처리 중 오류 발생" }, { status: 500 });
  }
}
