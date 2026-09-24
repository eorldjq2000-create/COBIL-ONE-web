import { apiError } from '@/lib/apiErrorResponse';
import { NextRequest, NextResponse } from "next/server";
import { getAdminDb } from "@/lib/firebase-admin";
import { verifyUser } from "@/lib/api-auth";
import { FieldValue } from "firebase-admin/firestore";
import { isLeaderOrMaster } from '@/lib/noticePermission';

export async function POST(request: NextRequest) {
  try {
    const auth = await verifyUser(request);
    if (auth.error || !auth.uid || !auth.userData) {
      return NextResponse.json({ error: auth.error || 'Unauthorized' }, { status: auth.status || 401 });
    }

    const uid = auth.uid;
    const userData = auth.userData;
    const company_code = userData.company_code;
    if (!company_code) return NextResponse.json({ error: "No company associated" }, { status: 400 });

    const adminDb = getAdminDb();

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
      const eventRef = eventsRef.doc(eventId);
      const eventDoc = await eventRef.get();
      if (!eventDoc.exists) {
        return NextResponse.json({ error: "Event not found" }, { status: 404 });
      }
      const existing = eventDoc.data();
      const hasUidField = Boolean(existing?.uid || existing?.created_by_uid || existing?.assignee_uid);

      let isCreator = false;
      if (hasUidField) {
        isCreator = Boolean(
          (existing?.uid && existing.uid === uid) ||
          (existing?.created_by_uid && existing.created_by_uid === uid)
        );
      } else {
        isCreator = Boolean(
          existing?.created_by && (existing.created_by === userData.user_name || existing.created_by === uid)
        );
      }
      const isPrivileged = isLeaderOrMaster(userData);
      if (!isCreator && !isPrivileged) {
        return NextResponse.json(
          { error: "Forbidden: 일정 작성자 또는 팀장급 이상만 일정을 수정할 수 있습니다" },
          { status: 403 }
        );
      }
      await eventRef.update(eventData);
    } else {
      return NextResponse.json({ error: "Invalid action or missing parameters" }, { status: 400 });
    }

    return NextResponse.json({ success: true });
  } catch (error: any) {
    return apiError(error);
  }
}
