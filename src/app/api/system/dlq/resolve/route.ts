import { NextRequest, NextResponse } from "next/server";
import { verifyFirebaseIdToken } from '@/lib/verify-firebase-token';
import { adminDb } from "@/lib/firebaseAdmin";

export async function POST(req: NextRequest) {
  try {
    const authHeader = req.headers.get("Authorization");
    if (!authHeader || !authHeader.startsWith("Bearer ")) {
      return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
    }

    const token = authHeader.split("Bearer ")[1];
    let decodedToken;
    try {
      const projectId = process.env.FIREBASE_PROJECT_ID || process.env.NEXT_PUBLIC_FIREBASE_PROJECT_ID;
    if (!projectId) throw new Error('Project ID missing');
    decodedToken = await verifyFirebaseIdToken(token, projectId);
    } catch (err) {
      return NextResponse.json({ error: "Invalid token" }, { status: 401 });
    }

    // eslint-disable-next-line no-restricted-syntax -- DiffViewerModal.tsx가 JSON 바디로 companyCode를 전송함
    const { companyCode: company_code, dlqItemId, originalAction, idempotencyKey, discard } = await req.json();

    if (!company_code || !dlqItemId) {
      return NextResponse.json({ error: "Missing required fields" }, { status: 400 });
    }

    if (!discard && !originalAction) {
      return NextResponse.json({ error: "Missing originalAction for overwrite" }, { status: 400 });
    }

    // [Multi-tenant Isolation]
    const userDoc = await adminDb.collection("Users").doc(decodedToken.uid).get();
    const userCompanyCode = userDoc.data()?.company_code;
    
    if (userCompanyCode !== company_code) {
      return NextResponse.json({ error: "Forbidden: Company code mismatch" }, { status: 403 });
    }

    // [Idempotency]
    if (idempotencyKey) {
      const lockRef = adminDb.collection("IdempotencyKeys").doc(idempotencyKey);
      try {
        await lockRef.create({
          created_at: new Date().toISOString(),
          action: discard ? "system_dlq_discard" : "system_dlq_resolve"
        });
      } catch (err: any) {
        if (err.code === 6) { // ALREADY_EXISTS
          return NextResponse.json({ message: "Already processed" }, { status: 200 });
        }
        throw err;
      }
    }

    // Use a batch or transaction to update both documents
    const batch = adminDb.batch();

    if (!discard && originalAction) {
      const { collectionName, documentId, data } = originalAction;
      const targetDocRef = adminDb
        .collection("Companies")
        .doc(company_code)
        .collection(collectionName)
        .doc(documentId);
      
      batch.set(targetDocRef, data, { merge: true });
    }

    const dlqRef = adminDb
      .collection("Companies")
      .doc(company_code)
      .collection("System_DLQ")
      .doc(dlqItemId);
    
    batch.update(dlqRef, { resolved: true, resolved_at: new Date().toISOString(), resolved_by: decodedToken.uid });

    await batch.commit();

    return NextResponse.json({ message: "DLQ item resolved successfully" }, { status: 200 });
  } catch (error: any) {
    console.error("DLQ Resolve Error:", error);
    return NextResponse.json({ error: error.message }, { status: 500 });
  }
}
