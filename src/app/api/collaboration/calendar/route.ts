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
      await eventsRef.doc(eventId).update(eventData);
    } else {
      return NextResponse.json({ error: "Invalid action or missing parameters" }, { status: 400 });
    }

    return NextResponse.json({ success: true });
  } catch (error: any) {
    return apiError(error);
  }
}
