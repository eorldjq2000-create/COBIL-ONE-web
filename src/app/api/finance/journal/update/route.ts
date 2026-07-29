import { NextRequest, NextResponse } from "next/server";
import { adminDb } from "@/lib/firebaseAdmin";

export async function POST(req: NextRequest) {
  try {
    const { companyCode, id, payload, idempotencyKey } = await req.json();

    if (!companyCode || !id || !payload) {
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
        createdAt: new Date().toISOString(),
        action: "finance_journal_update"
      });
    }

    const docRef = adminDb
      .collection("Companies")
      .doc(companyCode)
      .collection("JournalEntries")
      .doc(id);

    await docRef.set({
      ...payload,
      updated_at: new Date().toISOString()
    }, { merge: true });

    return NextResponse.json({ message: "Journal updated successfully" }, { status: 200 });
  } catch (error: any) {
    console.error("Journal Update Error:", error);
    return NextResponse.json({ error: error.message }, { status: 500 });
  }
}
