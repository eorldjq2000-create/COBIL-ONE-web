import { NextResponse } from "next/server";
import { getAdminDb } from "@/lib/firebase-admin";
import { verifyFirebaseIdToken } from "@/lib/verify-firebase-token";
import { FieldValue } from "firebase-admin/firestore";

export async function POST(request: Request) {
  try {
    const authHeader = request.headers.get("Authorization");
    if (!authHeader?.startsWith("Bearer ")) return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
    const token = authHeader.split("Bearer ")[1];
    const projectId = process.env.FIREBASE_PROJECT_ID || process.env.NEXT_PUBLIC_FIREBASE_PROJECT_ID || "";
    
    let decodedToken;
    try {
      decodedToken = await verifyFirebaseIdToken(token, projectId);
    } catch {
      return NextResponse.json({ error: "Invalid token" }, { status: 401 });
    }

    const uid = decodedToken.uid;
    const adminDb = getAdminDb();
    const userDoc = await adminDb.collection("Users").doc(uid).get();
    if (!userDoc.exists) return NextResponse.json({ error: "User not found" }, { status: 404 });
    
    const userData = userDoc.data()!;
    interface MessengerSendPayload {
      content?: string;
      chatId?: string;
      docData?: {
        content?: string;
        sender_name?: string;
        chatId?: string;
      };
    }

    const body = (await request.json()) as MessengerSendPayload;
    const rawContent = body.content || body.docData?.content;

    if (!rawContent || !rawContent.trim()) {
      return NextResponse.json({ error: "Message content is required" }, { status: 400 });
    }

    const company_code = userData.company_code || "";
    if (!company_code) return NextResponse.json({ error: "No company code" }, { status: 400 });

    // Sanitize message payload & BOLA Defense (Bind authenticated user identity)
    await adminDb.collection("Companies").doc(company_code).collection("Messenger").add({
      sender_uid: uid,
      sender_name: userData.user_name || body.docData?.sender_name || "사용자",
      content: rawContent.trim(),
      chatId: body.chatId || body.docData?.chatId || "global",
      created_at: FieldValue.serverTimestamp(),
      readBy: [uid]
    });

    return NextResponse.json({ success: true });
  } catch (error: unknown) {
    const errorMsg = error instanceof Error ? error.message : "Internal Server Error";
    console.error("[SECURITY_LOG] Messenger Send Error:", error);
    return NextResponse.json({ error: errorMsg }, { status: 500 });
  }
}
