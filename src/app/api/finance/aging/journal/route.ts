import { NextRequest, NextResponse } from "next/server";
import { verifyUser } from "@/lib/api-auth";
import { getAdminDb } from "@/lib/firebase-admin";
import { FieldValue } from "firebase-admin/firestore";
import { checkWritePermission } from "@/utils/permissions";

export async function POST(request: NextRequest) {
  try {
    const origin = request.headers.get("origin") || request.headers.get("referer");
    const siteUrl = process.env.NEXT_PUBLIC_SITE_URL || "http://localhost:3000";
    
    // CSRF Protection
    if (origin && !origin.startsWith(siteUrl) && !origin.includes("cobil.kr") && !origin.includes("localhost")) {
      return NextResponse.json({ error: "CSRF Token missing or invalid origin" }, { status: 403 });
    }

    const authResult = await verifyUser(request);
    if (authResult.error || !authResult.userData) {
      return NextResponse.json({ error: authResult.error || "Unauthorized" }, { status: authResult.status || 401 });
    }

    const uid = authResult.uid;
    const company_code = authResult.userData.company_code;
    const employeeName = authResult.userData.user_name || authResult.userData.name || "";

    if (!uid || !company_code) {
      return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
    }

    const isMasterOrAdmin = authResult.userData.role === 'master' || authResult.userData.role === 'admin' || Boolean(authResult.userData.is_master);
    const canWrite = isMasterOrAdmin || await checkWritePermission(uid, company_code, 'canWriteFinance', getAdminDb());
    if (!canWrite) {
      return NextResponse.json({ error: "전표 생성 권한이 없습니다. (권한: canWriteFinance)" }, { status: 403 });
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
