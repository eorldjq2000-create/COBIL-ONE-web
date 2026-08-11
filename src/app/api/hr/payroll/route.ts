import { NextRequest, NextResponse } from "next/server";
import { hrService } from "@/services/hr.service";
import { authService } from "@/services/auth.service";
import { verifyFirebaseIdToken } from "@/lib/verify-firebase-token";
import { getAdminDb } from "@/lib/firebase-admin";

// --- 공통 인증 헬퍼 (Session Cookie → Bearer Token 폴백) ---
async function authenticate(request: NextRequest) {
  let uid = "";
  let company_code = "";
  let user_name = "";

  // 1) Session Cookie Auth
  const sessionCookie = request.cookies.get("session")?.value;
  if (sessionCookie) {
    try {
      const decodedClaims = await authService.verifySessionCookie(sessionCookie);
      uid = decodedClaims.uid;
      // 구버전 세션 클레임 호환 폴백: company_code 우선, 없으면 레거시 키 참조
      company_code = decodedClaims.company_code || (decodedClaims as any)["companyCode"];
      user_name = decodedClaims.name || decodedClaims.user_name || "";
    } catch (e) {}
  }

  // 2) Fallback to Bearer Token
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
          // 구버전 Users 문서 호환 폴백: company_code 우선, 없으면 레거시 키 참조
          company_code = uData.company_code || (uData as any)["companyCode"];
          user_name = uData.user_name || uData.name || "";
        }
      } catch (e) {
        console.error("Bearer token verify error:", e);
      }
    }
  }

  return { uid, company_code, user_name };
}

// POST: 가상 계산 명세서를 실제 Payrolls 문서로 최초 저장
export async function POST(request: NextRequest) {
  try {
    const { uid, company_code } = await authenticate(request);

    if (!uid || !company_code) {
      return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
    }

    const body = await request.json();
    const result = await hrService.createPayroll(company_code, {
      ...body,
      created_by: uid,
    });

    return NextResponse.json({ success: true, id: result.id }, { status: 200 });
  } catch (error: any) {
    console.error("Payroll POST Error:", error);
    return NextResponse.json({ error: "급여 등록 처리 중 오류가 발생했습니다." }, { status: 500 });
  }
}

// PUT: 기존 Payrolls 문서 수정 저장
export async function PUT(request: NextRequest) {
  try {
    const { uid, company_code } = await authenticate(request);

    if (!uid || !company_code) {
      return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
    }

    const body = await request.json();
    const { payrollId, ...updateFields } = body;

    if (!payrollId) {
      return NextResponse.json({ error: "payrollId가 필요합니다." }, { status: 400 });
    }

    const adminDb = getAdminDb();
    await adminDb
      .collection("Companies")
      .doc(company_code)
      .collection("Payrolls")
      .doc(payrollId)
      .update(updateFields);

    return NextResponse.json({ success: true }, { status: 200 });
  } catch (error: any) {
    console.error("Payroll PUT Error:", error);
    return NextResponse.json({ error: "급여명세서 수정 중 오류가 발생했습니다." }, { status: 500 });
  }
}
