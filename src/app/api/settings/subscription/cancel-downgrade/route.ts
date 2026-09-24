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

    const adminDb = getAdminDb();
    const userData = auth.userData;
    const company_code = userData.company_code;

    if (!company_code || userData.role !== "master") {
      return NextResponse.json({ error: "구독 취소 권한이 없습니다." }, { status: 403 });
    }

    await adminDb.collection("Companies").doc(company_code).update({
      scheduledPlan: FieldValue.delete()
    });

    return NextResponse.json({ success: true });
  } catch (error: any) {
    return apiError(error);
  }
}
