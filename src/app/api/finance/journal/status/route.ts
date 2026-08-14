import { NextRequest, NextResponse } from "next/server";
import { adminDb } from "@/lib/firebaseAdmin";
import { verifyUser } from "@/lib/api-auth";
import { checkWritePermission } from "@/utils/permissions";
import { getAdminDb } from "@/lib/firebase-admin";

export async function POST(req: NextRequest) {
  try {
    const authResult = await verifyUser(req);
    if (authResult.error || !authResult.userData) {
      return NextResponse.json({ error: authResult.error || "Unauthorized" }, { status: authResult.status || 401 });
    }
    const uid = authResult.uid;
    const company_code = authResult.userData.company_code;
    const isMasterOrAdmin = authResult.userData.role === 'master' || authResult.userData.role === 'admin';

    const canWrite = isMasterOrAdmin || await checkWritePermission(uid, company_code, 'canWriteFinance', getAdminDb());
    if (!canWrite) {
      return NextResponse.json({ error: "전표 상태 변경 권한이 없습니다. (권한: canWriteFinance)" }, { status: 403 });
    }

    const { id, status, idempotencyKey } = await req.json();

    if (!id || !status) {
      return NextResponse.json({ error: "Missing required fields" }, { status: 400 });
    }

    // [멱등성 검증 - idempotencyKey가 전달된 경우]
    if (idempotencyKey) {
      const lockRef = adminDb.collection("IdempotencyKeys").doc(idempotencyKey);
      const lockDoc = await lockRef.get();
      if (lockDoc.exists) {
        return NextResponse.json({ message: "Already processed" }, { status: 200 });
      }
      await lockRef.set({
        created_at: new Date().toISOString(),
        action: "finance_journal_status_update"
      });
    }

    const docRef = adminDb
      .collection("Companies")
      .doc(company_code)
      .collection("JournalEntries")
      .doc(id);

    await docRef.update({
      status,
      updated_at: new Date().toISOString()
    });

    return NextResponse.json({ message: "Status updated successfully" }, { status: 200 });
  } catch (error: any) {
    console.error("Journal Status Update Error:", error);
    return NextResponse.json({ error: error.message }, { status: 500 });
  }
}
