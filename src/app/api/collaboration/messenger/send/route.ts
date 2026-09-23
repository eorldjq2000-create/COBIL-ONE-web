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
    const userData = auth.userData;
    const adminDb = getAdminDb();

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
  } catch (error: any) {
    return apiError(error);
  }
}
