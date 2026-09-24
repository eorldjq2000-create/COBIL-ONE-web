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
    const company_code = auth.userData.company_code;
    if (!company_code) {
      return NextResponse.json({ error: "No company associated" }, { status: 400 });
    }

    const adminDb = getAdminDb();

    const body = (await request.json()) as { messageIds?: string[] };
    const { messageIds } = body;

    if (!messageIds || !Array.isArray(messageIds)) {
      return NextResponse.json({ error: "Invalid request body" }, { status: 400 });
    }

    if (messageIds.length === 0) {
      return NextResponse.json({ success: true, updatedCount: 0 });
    }

    // Read all target messages first (read before write)
    const messengerColl = adminDb.collection("Companies").doc(company_code).collection("Messenger");
    const docSnaps = await Promise.all(
      messageIds.map((msgId) => (typeof msgId === "string" && msgId.trim() ? messengerColl.doc(msgId.trim()).get() : null))
    );

    const batch = adminDb.batch();
    let updatedCount = 0;

    for (const snap of docSnaps) {
      if (!snap || !snap.exists) continue;
      const data = snap.data();
      const msgChatId = data?.chatId || "global";

      // Verify user has access to this chat room
      const canRead = msgChatId === "global" ||
        (Array.isArray(data?.participants)
          ? data.participants.includes(uid)
          : (msgChatId.startsWith(`${uid}_`) || msgChatId.endsWith(`_${uid}`)));

      if (canRead) {
        batch.update(snap.ref, {
          readBy: FieldValue.arrayUnion(uid)
        });
        updatedCount++;
      }
    }

    if (updatedCount > 0) {
      await batch.commit();
    }

    return NextResponse.json({ success: true, updatedCount });
  } catch (error: any) {
    return apiError(error);
  }
}
