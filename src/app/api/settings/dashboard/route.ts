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

    const uid = auth.uid;
    const adminDb = getAdminDb();

    const body = await request.json();
    const { dashboard_widgets } = body;

    if (!dashboard_widgets) {
      return NextResponse.json({ error: "Invalid request body" }, { status: 400 });
    }

    await adminDb.collection("Users").doc(uid).update({
      dashboard_widgets
    });

    return NextResponse.json({ success: true });
  } catch (error: any) {
    return apiError(error);
  }
}
