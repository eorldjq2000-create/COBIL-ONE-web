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

    const adminDb = getAdminDb();
    const body = await request.json();
    const { action, alarmId } = body;

    const txRef = adminDb.collection("Companies").doc(company_code).collection("Inventory_Transactions");

    if (action === "read" && alarmId) {
      await txRef.doc(alarmId).update({ is_read: true });
    } else if (action === "dismiss" && alarmId) {
      await txRef.doc(alarmId).update({ is_alarm: false });
    } else if (action === "clearAll") {
      const { alarms } = body;
      const batch = adminDb.batch();
      for (const id of alarms) {
        batch.update(txRef.doc(id), { is_alarm: false, is_read: true });
      }
      await batch.commit();
    } else {
      return NextResponse.json({ error: "Invalid action" }, { status: 400 });
    }

    return NextResponse.json({ success: true });
  } catch (error: any) {
    return apiError(error);
  }
}
