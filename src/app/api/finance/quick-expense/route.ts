import { apiError } from '@/lib/apiErrorResponse';
import { NextRequest, NextResponse } from "next/server";
import { getAdminDb } from "@/lib/firebase-admin";
import { verifyUser } from "@/lib/api-auth";
import { FieldValue } from "firebase-admin/firestore";

export async function POST(request: NextRequest) {
  try {
    const auth = await verifyUser(request);
    if (auth.error || !auth.uid || !auth.userData) {
      return NextResponse.json({ error: auth.error || 'Unauthorized' }, { status: auth.status || 401 });
    }

    const uid = auth.uid;
    const adminDb = getAdminDb();
    const userData = auth.userData;
    const company_code = userData.company_code;
    const userName = userData.user_name || userData.name || "담당자";

    if (!company_code) {
      return NextResponse.json({ error: "회사 코드가 없습니다." }, { status: 400 });
    }

    const body = await request.json();
    const { amount, memo, receiptUrl } = body;

    const numAmount = Number(amount);
    if (isNaN(numAmount) || numAmount <= 0) {
      return NextResponse.json({ error: "올바른 지출 금액을 입력해 주세요." }, { status: 400 });
    }

    const batch = adminDb.batch();
    const expRef = adminDb.collection("Companies").doc(company_code).collection("Expenses").doc();
    const appRef = adminDb.collection("Companies").doc(company_code).collection("ApprovalDocs").doc();

    batch.set(expRef, {
      company_code: company_code,
      amount: numAmount,
      description: memo || "간이지출",
      status: "draft",
      receipt_url: receiptUrl || null,
      created_by: userName,
      created_at: FieldValue.serverTimestamp(),
    });

    batch.set(appRef, {
      company_code: company_code,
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
    return apiError(error);
  }
}
