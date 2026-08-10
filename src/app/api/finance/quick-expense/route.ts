import { NextRequest, NextResponse } from "next/server";
import { getAdminDb } from "@/lib/firebase-admin";
import { verifyFirebaseIdToken } from "@/lib/verify-firebase-token";
import { FieldValue } from "firebase-admin/firestore";

export async function POST(request: NextRequest) {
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
    const companyCode = userData.company_code || userData.companyCode;
    const userName = userData.user_name || userData.name || "담당자";

    if (!companyCode) {
      return NextResponse.json({ error: "회사 코드가 없습니다." }, { status: 400 });
    }

    const body = await request.json();
    const { amount, memo, receiptUrl } = body;

    const numAmount = Number(amount);
    if (isNaN(numAmount) || numAmount <= 0) {
      return NextResponse.json({ error: "올바른 지출 금액을 입력해 주세요." }, { status: 400 });
    }

    const batch = adminDb.batch();
    const expRef = adminDb.collection("Companies").doc(companyCode).collection("Expenses").doc();
    const appRef = adminDb.collection("Companies").doc(companyCode).collection("ApprovalDocs").doc();

    batch.set(expRef, {
      company_code: companyCode,
      amount: numAmount,
      description: memo || "간이지출",
      status: "draft",
      receipt_url: receiptUrl || null,
      created_by: userName,
      created_at: FieldValue.serverTimestamp(),
    });

    batch.set(appRef, {
      company_code: companyCode,
      title: `[간이지출전표] ${userName} - ₩${numAmount.toLocaleString()}`,
      requester: userName,
      requester_uid: uid,
      status: "draft",
      receipt_url: receiptUrl || null,
      created_at: FieldValue.serverTimestamp(),
    });

    await batch.commit();

    return NextResponse.json({ success: true, expenseId: expRef.id, approvalId: appRef.id }, { status: 200 });
  } catch (error: any) {
    console.error("Quick Expense API Error:", error);
    return NextResponse.json({ error: "간이지출 작성 중 서버 오류가 발생했습니다." }, { status: 500 });
  }
}
