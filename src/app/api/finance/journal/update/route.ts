import { NextRequest, NextResponse } from "next/server";
import { adminDb } from "@/lib/firebaseAdmin";
import { verifyUser } from "@/lib/api-auth";

export async function POST(req: NextRequest) {
  try {
    const { companyCode: rawCompanyCode, id, payload, idempotencyKey } = await req.json();

    const { uid, userData, status, error } = await verifyUser(req);
    if (status !== 200 || !userData) {
      return NextResponse.json({ error: error || "Unauthorized" }, { status: 401 });
    }
    
    const companyCode = userData.company_code;

    if (!companyCode || !id || !payload) {
      return NextResponse.json({ error: "Missing required fields" }, { status: 400 });
    }
    
    if (rawCompanyCode && rawCompanyCode !== companyCode) {
      console.warn(`[SECURITY] BOLA Attack detected: User ${uid} tried to update journal for company ${rawCompanyCode} but belongs to ${companyCode}`);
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

    await adminDb.runTransaction(async (transaction) => {
      const docSnapshot = await transaction.get(docRef);
      if (!docSnapshot.exists) {
        throw new Error("Journal entry not found");
      }

      const existingData = docSnapshot.data() || {};
      
      // Optimistic Locking: version 대조
      if (typeof payload.version === 'number' && typeof existingData.version === 'number') {
        if (payload.version !== existingData.version) {
          const conflictError: any = new Error("Data conflict detected");
          conflictError.status = 409;
          conflictError.serverData = existingData;
          throw conflictError;
        }
      }

      transaction.set(docRef, {
        ...payload,
        version: (existingData.version || 0) + 1,
        updated_at: new Date().toISOString(),
        last_modified_by: userData.displayName || userData.email || "Unknown"
      }, { merge: true });
    });

    return NextResponse.json({ message: "Journal updated successfully" }, { status: 200 });
  } catch (error: any) {
    console.error("Journal Update Error:", error);
    if (error.status === 409) {
      return NextResponse.json({ error: error.message, serverData: error.serverData }, { status: 409 });
    }
    return NextResponse.json({ error: error.message }, { status: 500 });
  }
}
