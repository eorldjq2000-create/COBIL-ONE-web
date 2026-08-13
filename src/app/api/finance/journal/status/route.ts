import { NextRequest, NextResponse } from "next/server";
import { adminDb } from "@/lib/firebaseAdmin";

export async function POST(req: NextRequest) {
  try {
    const { company_code: raw_company_code, id, status, idempotencyKey } = await req.json();

    if (!raw_company_code || !id || !status) {
      return NextResponse.json({ error: "Missing required fields" }, { status: 400 });
    }

    const company_code = raw_company_code;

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
