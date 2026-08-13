import { NextRequest, NextResponse } from "next/server";
import { getAdminDb } from "@/lib/firebase-admin";
import { verifyUser } from "@/lib/api-auth";
import { FieldValue } from "firebase-admin/firestore";

export async function POST(request: NextRequest) {
  try {
    const authResult = await verifyUser(request);
    if (authResult.error || !authResult.userData) {
      return NextResponse.json({ error: authResult.error || "Unauthorized" }, { status: authResult.status || 401 });
    }

    const uid = authResult.uid;
    const userData = authResult.userData;
    const company_code = userData.company_code;

    if (!company_code) {
      return NextResponse.json({ error: "No company associated" }, { status: 400 });
    }

    const isMaster = userData.role === "master";
    if (!isMaster) {
      return NextResponse.json({ error: "급여 설정은 마스터 계정만 가능합니다." }, { status: 403 });
    }

    const body = await request.json();
    const { settings } = body;

    if (!settings) {
      return NextResponse.json({ error: "Invalid request body" }, { status: 400 });
    }

    const adminDb = getAdminDb();
    const payrollRef = adminDb.collection("Companies").doc(company_code).collection("Settings").doc("Payroll");
    
    await payrollRef.set({
      ...settings,
      updated_at: FieldValue.serverTimestamp(),
      updated_by: uid
    });

    return NextResponse.json({ success: true });
  } catch (error: any) {
    console.error("[SECURITY_LOG] HR Payroll Settings Error:", error);
    return NextResponse.json({ error: "Internal Server Error (Code: 500-HR)" }, { status: 500 });
  }
}
