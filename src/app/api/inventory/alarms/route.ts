import { apiError } from '@/lib/apiErrorResponse';
import { NextRequest, NextResponse } from "next/server";
import { getAdminDb } from "@/lib/firebase-admin";
import { verifyUser } from "@/lib/api-auth";

export async function POST(request: NextRequest) {
  try {
    const auth = await verifyUser(request);
    if (auth.error || !auth.uid || !auth.userData) {
      return NextResponse.json({ error: auth.error || 'Unauthorized' }, { status: auth.status || 401 });
    }

    const userData = auth.userData;
    const company_code = userData.company_code;
    if (!company_code) return NextResponse.json({ error: "No company associated" }, { status: 400 });

    const body = await request.json();
    const { action } = body;

    if (action !== 'read' && action !== 'dismiss' && action !== 'clearAll') {
      return NextResponse.json({ error: "Invalid action" }, { status: 400 });
    }

    let targetIds: unknown[];
    if (body.alarms !== undefined) {
      if (!Array.isArray(body.alarms)) {
        return NextResponse.json({ error: "alarms must be an array" }, { status: 400 });
      }
      targetIds = body.alarms;
    } else if (body.alarmIds !== undefined) {
      if (!Array.isArray(body.alarmIds)) {
        return NextResponse.json({ error: "alarmIds must be an array" }, { status: 400 });
      }
      targetIds = body.alarmIds;
    } else if (body.alarmId !== undefined) {
      if (typeof body.alarmId !== 'string' || !body.alarmId.trim()) {
        return NextResponse.json({ error: "alarmId must be a non-empty string" }, { status: 400 });
      }
      targetIds = [body.alarmId.trim()];
    } else {
      return NextResponse.json({ error: "Target alarm IDs required" }, { status: 400 });
    }

    if (targetIds.length === 0) {
      return NextResponse.json({ error: "Target alarm IDs cannot be empty" }, { status: 400 });
    }

    if (targetIds.length > 500) {
      return NextResponse.json({ error: "Cannot process more than 500 alarms at once" }, { status: 400 });
    }

    for (const id of targetIds) {
      if (typeof id !== 'string' || !id.trim()) {
        return NextResponse.json({ error: "All alarm IDs must be non-empty strings" }, { status: 400 });
      }
    }

    const adminDb = getAdminDb();
    const txRef = adminDb.collection("Companies").doc(company_code).collection("Inventory_Transactions");

    const batch = adminDb.batch();
    for (const id of targetIds as string[]) {
      if (action === "read") {
        batch.update(txRef.doc(id), { is_read: true });
      } else if (action === "dismiss") {
        batch.update(txRef.doc(id), { is_alarm: false });
      } else if (action === "clearAll") {
        batch.update(txRef.doc(id), { is_alarm: false, is_read: true });
      }
    }
    await batch.commit();

    return NextResponse.json({ success: true });
  } catch (error: any) {
    return apiError(error);
  }
}
