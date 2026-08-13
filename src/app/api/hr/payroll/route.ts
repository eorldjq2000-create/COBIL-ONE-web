import { NextRequest, NextResponse } from "next/server";
import { hrService } from "@/services/hr.service";
import { verifyUser } from "@/lib/api-auth";
import { getAdminDb } from "@/lib/firebase-admin";
import { checkWritePermission } from "@/utils/permissions";

const PAYROLL_UPDATE_WHITELIST = [
  "base_salary",
  "bonus",
  "meals",
  "car_allowance",
  "child_allowance",
  "tenure_allowance",
  "other_allowance",
  "health",
  "long_term_care",
  "pension",
  "employment",
  "income_tax",
  "local_tax",
  "other_deduction",
  "deduction",
  "net_pay",
  "working_days",
  "total_working_hours",
  "overtime_hours",
  "extended_hours",
  "night_hours",
  "holiday_hours",
  "hourly_wage",
  "dependents",
  "status",
];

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

    const adminDb = getAdminDb();
    const canWrite = await checkWritePermission(uid, company_code, "canWriteFinance", adminDb);
    if (!canWrite) {
      return NextResponse.json({ error: "급여 작성/등록 권한이 없습니다." }, { status: 403 });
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

    const adminDb = getAdminDb();
    const canWrite = await checkWritePermission(uid, company_code, "canWriteFinance", adminDb);
    if (!canWrite) {
      return NextResponse.json({ error: "급여 수정 권한이 없습니다." }, { status: 403 });
    }

    const body = await request.json();
    const { payrollId, ...updateFields } = body;

    if (!payrollId) {
      return NextResponse.json({ error: "payrollId가 필요합니다." }, { status: 400 });
    }

    const safeUpdateFields: Record<string, any> = {};
    for (const key of PAYROLL_UPDATE_WHITELIST) {
      if (Object.prototype.hasOwnProperty.call(updateFields, key)) {
        safeUpdateFields[key] = updateFields[key];
      }
    }

    await adminDb
      .collection("Companies")
      .doc(company_code)
      .collection("Payrolls")
      .doc(payrollId)
      .update(safeUpdateFields);

    return NextResponse.json({ success: true }, { status: 200 });
  } catch (error: any) {
    console.error("Payroll PUT Error:", error);
    return NextResponse.json({ error: "급여명세서 수정 중 오류가 발생했습니다." }, { status: 500 });
  }
}

