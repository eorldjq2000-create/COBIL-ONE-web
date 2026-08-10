import { NextRequest, NextResponse } from "next/server";
import { hrService } from "@/services/hr.service";
import { authService } from "@/services/auth.service";
import { verifyFirebaseIdToken } from "@/lib/verify-firebase-token";
import { getAdminDb } from "@/lib/firebase-admin";

export async function POST(request: NextRequest) {
  try {
    const origin = request.headers.get("origin") || request.headers.get("referer");
    const siteUrl = process.env.NEXT_PUBLIC_SITE_URL || "http://localhost:3000";
    
    // CSRF Protection
    if (origin && !origin.startsWith(siteUrl) && !origin.includes("cobil.kr") && !origin.includes("localhost")) {
      return NextResponse.json({ error: "CSRF Token missing or invalid origin" }, { status: 403 });
    }

    let uid = "";
    let companyCode = "";
    let employeeName = "";

    // 1) Session Cookie Auth
    const sessionCookie = request.cookies.get("session")?.value;
    if (sessionCookie) {
      try {
        const decodedClaims = await authService.verifySessionCookie(sessionCookie);
        uid = decodedClaims.uid;
        companyCode = decodedClaims.companyCode || decodedClaims.company_code;
        employeeName = decodedClaims.name || decodedClaims.user_name || "";
      } catch (e) {
        // Fallback to Bearer token
      }
    }

    // 2) Fallback to Bearer Authorization Header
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
            employeeName = uData.user_name || uData.name || "";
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

    const result = await hrService.punchAttendance(companyCode, {
      ...body,
      uid,
      employee_name: body.employee_name || employeeName || "직원"
    });

    return NextResponse.json({ success: true, id: result.id }, { status: 200 });
  } catch (error) {
    console.error("Attendance API Error:", error);
    if (error instanceof Error && error.message === 'Unauthorized') {
      return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
    }
    return NextResponse.json({ error: "시스템 처리 중 오류가 발생했습니다. (Err-500)" }, { status: 500 });
  }
}
