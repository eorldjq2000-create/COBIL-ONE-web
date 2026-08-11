import { NextRequest, NextResponse } from "next/server";
import { authService } from "@/services/auth.service";
import { verifyFirebaseIdToken } from "@/lib/verify-firebase-token";
import { getAdminDb } from "@/lib/firebase-admin";
import { FieldValue } from "firebase-admin/firestore";

export async function POST(request: NextRequest) {
  try {
    const origin = request.headers.get("origin") || request.headers.get("referer");
    const siteUrl = process.env.NEXT_PUBLIC_SITE_URL || "http://localhost:3000";
    
    // CSRF Protection
    if (origin && !origin.startsWith(siteUrl) && !origin.includes("cobil.kr") && !origin.includes("localhost")) {
      return NextResponse.json({ error: "CSRF Token missing or invalid origin" }, { status: 403 });
    }

    let uid = "";
    let company_code = "";
    let employeeName = "";

    // 1) Session Cookie Auth
    const sessionCookie = request.cookies.get("session")?.value;
    if (sessionCookie) {
      try {
        const decodedClaims = await authService.verifySessionCookie(sessionCookie);
        uid = decodedClaims.uid;
        company_code = decodedClaims.company_code || decodedClaims.company_code;
        employeeName = decodedClaims.name || decodedClaims.user_name || "";
      } catch (e) {
        // Fallback to Bearer token
      }
    }

    // 2) Fallback to Bearer Authorization Header
    if (!uid || !company_code) {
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
            company_code = uData.company_code || uData.company_code;
            employeeName = uData.user_name || uData.name || "";
          }
        } catch (e) {
          console.error("Bearer token verify error:", e);
        }
      }
    }

    if (!uid || !company_code) {
      return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
    }

    const body = await request.json();
    const { totalAllowance } = body;

    if (!totalAllowance || typeof totalAllowance !== "number" || totalAllowance <= 0) {
      return NextResponse.json({ error: "유효하지 않은 대손충당금 금액입니다." }, { status: 400 });
    }

    // KST 날짜 계산 (UTC+9)
    const nowUtc = new Date();
    const kstDate = new Date(nowUtc.getTime() + 9 * 60 * 60 * 1000);
    const dateStr = kstDate.toISOString().split("T")[0];

    const adminDb = getAdminDb();
    const docRef = adminDb.collection("Companies").doc(company_code).collection("JournalEntries").doc();

    await docRef.set({
      date: dateStr,
      title: "기말 대손충당금 결산 분개",
      debit: totalAllowance,
      credit: totalAllowance,
      debitAccount: "대손상각비",
      creditAccount: "대손충당금",
      status: "APPROVED",
      created_at: FieldValue.serverTimestamp(),
      created_by: employeeName || "담당자"
    });

    return NextResponse.json({ success: true, id: docRef.id }, { status: 200 });
  } catch (error) {
    console.error("Aging Journal API Error:", error);
    return NextResponse.json({ error: "시스템 처리 중 오류가 발생했습니다. (Err-500)" }, { status: 500 });
  }
}
