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

    const batch = adminDb.batch();
    for (const msgId of messageIds) {
      const msgRef = adminDb.collection("Companies").doc(company_code).collection("Messenger").doc(msgId);
      batch.update(msgRef, {
        readBy: FieldValue.arrayUnion(uid)
      });
    }
    await batch.commit();

    return NextResponse.json({ success: true });
  } catch (error: any) {
    return apiError(error);
  }
}
