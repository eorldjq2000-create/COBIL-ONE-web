import { apiError } from '@/lib/apiErrorResponse';
import { NextRequest, NextResponse } from "next/server";
import { hrService } from "@/services/hr.service";
import { verifyUser } from "@/lib/api-auth";
import { getAdminDb } from "@/lib/firebase-admin";
import { checkWritePermission } from "@/utils/permissions";

const AMOUNT_FIELDS = [
  "base_salary", "bonus", "meals", "car_allowance", "child_allowance",
  "tenure_allowance", "other_allowance", "health", "long_term_care",
  "pension", "employment", "income_tax", "local_tax", "other_deduction",
  "deduction", "net_pay",
];

const PAYROLL_UPDATE_WHITELIST = [
  ...AMOUNT_FIELDS,
  "working_days", "total_working_hours", "overtime_hours",
  "extended_hours", "night_hours", "holiday_hours",
  "hourly_wage", "dependents", "status",
  "tax_type", "is_external",
];

const ALBA_FREE_TAX_TYPES = new Set([
  "FREELANCER_3_3",
  "FOUR_INSURANCES",
  "PART_TIME_EMPLOYMENT",
  "NONE",
]);

function hasPayrollAccess(userData: any): boolean {
  if (!userData) return false;
  if (userData.role === 'master' || userData.role === 'admin') return true;
  if (userData.rank === '대표') return true;
  if (userData.custom_permissions?.canViewAllPayroll === true) return true;
  return false;
}

function validateAmounts(data: Record<string, any>): string | null {
  for (const field of AMOUNT_FIELDS) {
    if (data[field] !== undefined && data[field] !== null && data[field] !== '') {
      const val = Number(data[field]);
      if (isNaN(val) || !Number.isInteger(val) || val < 0) {
        return `금액 필드(${field})는 0 이상의 정수여야 합니다.`;
      }
    }
  }
  return null;
}

async function authenticate(request: NextRequest) {
  const authResult = await verifyUser(request);
  if (authResult.error || !authResult.userData) {
    return { uid: "", company_code: "", user_name: "", userData: null };
  }
  const uid = authResult.uid;
  const company_code = authResult.userData.company_code || "";
  const user_name = authResult.userData.user_name || authResult.userData.name || "";
  return { uid, company_code, user_name, userData: authResult.userData };
}

// POST: 가상 계산 명세서를 실제 Payrolls 문서로 최초 저장
export async function POST(request: NextRequest) {
  try {
    const { uid, company_code, userData } = await authenticate(request);
    if (!uid || !company_code) {
      return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
    }

    const adminDb = getAdminDb();
    const canWrite = await checkWritePermission(uid, company_code, "canWriteFinance", adminDb);
    if (!canWrite || !hasPayrollAccess(userData)) {
      return NextResponse.json({ error: "급여 작성/등록 권한이 없습니다." }, { status: 403 });
    }

    const idempotencyKey = request.headers.get("Idempotency-Key");
    if (!idempotencyKey) {
      return NextResponse.json({ error: "Idempotency-Key 헤더가 필요합니다." }, { status: 400 });
    }

    const idempotencyRef = adminDb.collection("Companies").doc(company_code).collection("IdempotentKeys").doc(idempotencyKey);
    const idDoc = await idempotencyRef.get();
    if (idDoc.exists) {
      return NextResponse.json({ success: true, id: idDoc.data()?.payrollId, duplicated: true }, { status: 200 });
    }

    const body = await request.json();
    const rawUid = body.employee_uid;
    const isUidEmpty = !rawUid || typeof rawUid !== "string" || rawUid.trim() === "";

    let finalEmployeeUid: string | null = null;
    let isExternal = false;

    if (isUidEmpty) {
      const hasValidTaxType = typeof body.tax_type === "string" && ALBA_FREE_TAX_TYPES.has(body.tax_type);
      const empName = typeof body.employee_name === "string" ? body.employee_name.trim() : "";
      const hasValidName = empName.length >= 1 && empName.length <= 50;

      if (hasValidTaxType && hasValidName) {
        finalEmployeeUid = null;
        isExternal = true;
      } else {
        return NextResponse.json({ error: "employee_uid는 필수입니다." }, { status: 400 });
      }
    } else {
      const employee_uid = rawUid.trim();
      const companyUserSnap = await adminDb.collection("Companies").doc(company_code).collection("Users").doc(employee_uid).get();
      let isSameCompany = companyUserSnap.exists;
      if (!isSameCompany) {
        const rootUserSnap = await adminDb.collection("Users").doc(employee_uid).get();
        if (rootUserSnap.exists && rootUserSnap.data()?.company_code === company_code) {
          isSameCompany = true;
        }
      }
      if (!isSameCompany) {
        return NextResponse.json({ error: "해당 회사 소속 직원이 아닙니다." }, { status: 400 });
      }
      finalEmployeeUid = employee_uid;
    }

    const amountError = validateAmounts(body);
    if (amountError) {
      return NextResponse.json({ error: amountError }, { status: 400 });
    }

    const payrollPayload = {
      ...body,
      employee_uid: finalEmployeeUid,
      ...(isExternal ? { is_external: true } : {}),
      created_by: uid,
    };

    const result = await hrService.createPayroll(company_code, payrollPayload);

    await idempotencyRef.set({
      payrollId: result.id,
      created_at: new Date().toISOString(),
      created_by: uid,
    });

    return NextResponse.json({ success: true, id: result.id }, { status: 200 });
  } catch (error: any) {
    if (error?.status === 400) {
      return apiError(error, '잘못된 요청입니다.', 400);
    }
    return apiError(error);
  }
}

// PUT: 기존 Payrolls 문서 수정 저장
export async function PUT(request: NextRequest) {
  try {
    const { uid, company_code, userData } = await authenticate(request);
    if (!uid || !company_code) {
      return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
    }

    const adminDb = getAdminDb();
    const canWrite = await checkWritePermission(uid, company_code, "canWriteFinance", adminDb);
    if (!canWrite || !hasPayrollAccess(userData)) {
      return NextResponse.json({ error: "급여 수정 권한이 없습니다." }, { status: 403 });
    }

    const body = await request.json();
    const { payrollId, ...updateFields } = body;
    if (!payrollId) {
      return NextResponse.json({ error: "payrollId가 필요합니다." }, { status: 400 });
    }

    const payrollRef = adminDb.collection("Companies").doc(company_code).collection("Payrolls").doc(payrollId);
    const payrollSnap = await payrollRef.get();
    if (!payrollSnap.exists) {
      return NextResponse.json({ error: "급여 명세서를 찾을 수 없습니다." }, { status: 404 });
    }

    if (payrollSnap.data()?.status === "PAID") {
      return NextResponse.json({ error: "지급 완료된 급여 명세서는 수정할 수 없습니다." }, { status: 409 });
    }

    const amountError = validateAmounts(updateFields);
    if (amountError) {
      return NextResponse.json({ error: amountError }, { status: 400 });
    }

    const safeUpdateFields: Record<string, any> = {};
    for (const key of PAYROLL_UPDATE_WHITELIST) {
      if (Object.prototype.hasOwnProperty.call(updateFields, key)) {
        safeUpdateFields[key] = updateFields[key];
      }
    }

    await payrollRef.update(safeUpdateFields);
    return NextResponse.json({ success: true }, { status: 200 });
  } catch (error: any) {
    return apiError(error);
  }
}
