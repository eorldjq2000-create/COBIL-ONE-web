import { NextResponse } from "next/server";
import { getAdminDb } from "@/lib/firebase-admin";
import { verifyFirebaseIdToken } from "@/lib/verify-firebase-token";
import { FieldValue } from "firebase-admin/firestore";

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
    const company_code = userDoc.data()?.company_code;
    if (!company_code) {
      return NextResponse.json({ error: "No company associated" }, { status: 400 });
    }

    const body = (await request.json()) as { messageIds?: string[] };
    const { messageIds } = body;

    if (!messageIds || !Array.isArray(messageIds)) {
      return NextResponse.json({ error: "Invalid request body" }, { status: 400 });
    }

    const batch = adminDb.batch();
    for (const msgId of messageIds) {
      const msgRef = adminDb.collection("Companies").doc(company_code).collection("Messenger").doc(msgId);
      batch.update(msgRef, {
        readBy: FieldValue.arrayUnion(uid)
      });
    }
    await batch.commit();

    return NextResponse.json({ success: true });
  } catch (error: unknown) {
    console.error("[SECURITY_LOG] Messenger Read Error:", error);
    return NextResponse.json({ error: "Internal Server Error" }, { status: 500 });
  }
}
