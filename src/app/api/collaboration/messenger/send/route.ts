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

    let chatId = body.chatId || body.docData?.chatId || "global";
    let otherUid = "";
    if (chatId !== "global") {
      if (chatId.startsWith(`${uid}_`)) {
        otherUid = chatId.slice(uid.length + 1);
      } else if (chatId.endsWith(`_${uid}`)) {
        otherUid = chatId.slice(0, -(uid.length + 1));
      } else {
        return NextResponse.json({ error: "Forbidden: 본인이 속한 대화방이 아닙니다" }, { status: 403 });
      }

      if (!otherUid || [uid, otherUid].sort().join('_') !== chatId) {
        return NextResponse.json({ error: "Forbidden: 유효하지 않은 대화방 식별자입니다" }, { status: 403 });
      }

      const otherUserDoc = await adminDb.collection("Users").doc(otherUid).get();
      if (!otherUserDoc.exists || otherUserDoc.data()?.company_code !== company_code) {
        return NextResponse.json({ error: "Forbidden: 같은 회사 소속 사용자만 대화할 수 있습니다" }, { status: 403 });
      }
    }

    // Sanitize message payload & BOLA Defense (Bind authenticated user identity)
    const messageDoc: Record<string, any> = {
      sender_uid: uid,
      sender_name: userData.user_name || body.docData?.sender_name || "사용자",
      content: rawContent.trim(),
      chatId,
      created_at: FieldValue.serverTimestamp(),
      readBy: [uid]
    };

    if (chatId !== "global") {
      messageDoc.participants = [uid, otherUid].sort();
    }

    await adminDb.collection("Companies").doc(company_code).collection("Messenger").add(messageDoc);

    return NextResponse.json({ success: true });
  } catch (error: any) {
    return apiError(error);
  }
}
