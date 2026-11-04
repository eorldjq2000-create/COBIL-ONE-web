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

    // master/admin 권한 검사
    const role = userData.role;
    if (role !== 'master' && role !== 'admin') {
      return NextResponse.json({ error: 'Forbidden', code: 'FORBIDDEN' }, { status: 403 });
    }

    const adminDb = getAdminDb();
    
    const body = await request.json();
    const { auto_ai_report_enabled } = body;

    if (typeof auto_ai_report_enabled !== 'boolean') {
      return NextResponse.json({ error: "Invalid payload" }, { status: 400 });
    }

    await adminDb.collection("Companies").doc(company_code).update({ auto_ai_report_enabled });

    return NextResponse.json({ success: true });
  } catch (error: any) {
    return apiError(error);
  }
}
