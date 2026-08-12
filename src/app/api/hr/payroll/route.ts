import { NextRequest, NextResponse } from "next/server";
import { hrService } from "@/services/hr.service";
import { verifyUser } from "@/lib/api-auth";
import { getAdminDb } from "@/lib/firebase-admin";

async function authenticate(request: NextRequest) {
  const authResult = await verifyUser(request);
  if (authResult.error || !authResult.userData) {
    return { uid: "", company_code: "", user_name: "" };
  }
  const uid = authResult.uid;
  const company_code = authResult.userData.company_code || "";
  const user_name = authResult.userData.user_name || authResult.userData.name || "";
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
