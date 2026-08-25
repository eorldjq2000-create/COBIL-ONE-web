import { apiError } from '@/lib/apiErrorResponse';
import { NextRequest, NextResponse } from "next/server";
import { verifyUser } from "@/lib/api-auth";
import { getAdminDb } from "@/lib/firebase-admin";
import { FieldValue } from "firebase-admin/firestore";
import { checkWritePermission } from "@/utils/permissions";
import { isAllowedOrigin } from "@/lib/security/originGuard";

export async function POST(request: NextRequest) {
  try {
    const origin = request.headers.get("origin") || request.headers.get("referer");
    const siteUrl = process.env.NEXT_PUBLIC_SITE_URL || "http://localhost:3000";
    
    // CSRF Protection
    if (!isAllowedOrigin(origin, siteUrl)) {
      return NextResponse.json({ error: "CSRF Token missing or invalid origin" }, { status: 403 });
    }

    const authResult = await verifyUser(request);
    if (authResult.error || !authResult.userData) {
      return NextResponse.json({ error: authResult.error || "Unauthorized" }, { status: authResult.status || 401 });
    }

    const uid = authResult.uid;
    const company_code = authResult.userData.company_code;

    if (!uid || !company_code) {
      return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
    }

    const adminDb = getAdminDb();
    const hasPerm = await checkWritePermission(uid, company_code, 'canWriteFinance', adminDb);
    if (!hasPerm) {
      return NextResponse.json({ error: "canWriteFinance 권한이 필요합니다." }, { status: 403 });
    }

    const body = await request.json();
    const { totalAllowance, reason } = body;

    if (typeof totalAllowance !== 'number' || totalAllowance <= 0) {
      return NextResponse.json({ error: "유효한 설정 금액(totalAllowance)이 필요합니다." }, { status: 400 });
    }

    const journalRef = adminDb.collection("Companies").doc(company_code).collection("Journals").doc();

    const journalData = {
      id: journalRef.id,
      company_code,
      created_by: uid,
      created_at: FieldValue.serverTimestamp(),
      status: 'APPROVED',
      debit: totalAllowance,
      credit: totalAllowance,
      debitAccount: '대손상각비',
      creditAccount: '대손충당금',
      reason: reason || '연령분석 기반 대손충당금 설정',
    };

    await journalRef.set(journalData);

    return NextResponse.json({ success: true, id: journalRef.id, message: "대손충당금 전표가 승인 등록되었습니다." }, { status: 200 });

  } catch (error: any) {
    return apiError(error, "aging_journal_create_error");
  }
}
