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
    if (!userDoc.exists) return NextResponse.json({ error: "User not found" }, { status: 404 });
    
    const userData = userDoc.data()!;
    const company_code = userData.company_code;
    if (!company_code) return NextResponse.json({ error: "No company associated" }, { status: 400 });

    interface CalendarEventPayload {
      action: 'create' | 'update';
      eventId?: string;
      eventData?: Record<string, unknown>;
    }

    const body = (await request.json()) as CalendarEventPayload;
    const { action, eventId, eventData } = body;

    const eventsRef = adminDb.collection("Companies").doc(company_code).collection("Events");

    if (action === "create" && eventData) {
      await eventsRef.add({
        ...eventData,
        company_code: company_code,
        created_by: userData.user_name || "Unknown",
        uid,
        created_at: FieldValue.serverTimestamp()
      });
    } else if (action === "update" && eventId && eventData) {
      await eventsRef.doc(eventId).update(eventData);
    } else {
      return NextResponse.json({ error: "Invalid action or missing parameters" }, { status: 400 });
    }

    return NextResponse.json({ success: true });
  } catch (error: unknown) {
    console.error("[SECURITY_LOG] Calendar Event Error:", error);
    return NextResponse.json({ error: "Internal Server Error" }, { status: 500 });
  }
}
