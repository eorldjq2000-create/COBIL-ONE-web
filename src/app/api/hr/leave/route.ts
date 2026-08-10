import { NextRequest, NextResponse } from "next/server";
import { hrService } from "@/services/hr.service";
import { authService } from "@/services/auth.service";
import { verifyFirebaseIdToken } from "@/lib/verify-firebase-token";
import { getAdminDb } from "@/lib/firebase-admin";

export async function POST(request: NextRequest) {
  try {
    let uid = "";
    let companyCode = "";
    let userName = "";

    // 1) Session Cookie Auth
    const sessionCookie = request.cookies.get("session")?.value;
    if (sessionCookie) {
      try {
        const decodedClaims = await authService.verifySessionCookie(sessionCookie);
        uid = decodedClaims.uid;
        companyCode = decodedClaims.companyCode || decodedClaims.company_code;
        userName = decodedClaims.name || decodedClaims.user_name || "";
      } catch (e) {}
    }

    // 2) Fallback to Bearer Token
    if (!uid || !companyCode) {
      const authHeader = request.headers.get("Authorization");
      if (authHeader?.startsWith("Bearer ")) {
        const token = authHeader.split("Bearer ")[1];
        const projectId = process.env.FIREBASE_PROJECT_ID || process.env.NEXT_PUBLIC_FIREBASE_PROJECT_ID || "";
        try {
          const decodedToken = await verifyFirebaseIdToken(token, projectId);
          uid = decodedToken.uid;
          
          const adminDb = getAdminDb();
          const userDoc = await adminDb.collection("Users").doc(uid).get();
          if (userDoc.exists) {
            const uData = userDoc.data()!;
            companyCode = uData.company_code || uData.companyCode;
            userName = uData.user_name || uData.name || "";
          }
        } catch (e) {
          console.error("Bearer token verify error:", e);
        }
      }
    }

    if (!uid || !companyCode) {
      return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
    }

    const body = await request.json();
    const result = await hrService.requestLeave(companyCode, {
      ...body,
      uid,
      employee_name: body.employee_name || userName || "직원",
    });

    return NextResponse.json({ success: true, id: result.id }, { status: 200 });
  } catch (error: any) {
    console.error("Leave API Error:", error);
    return NextResponse.json({ error: "휴가 신청 처리 중 오류가 발생했습니다." }, { status: 500 });
  }
}
