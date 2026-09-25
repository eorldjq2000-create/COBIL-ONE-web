import { apiError } from '@/lib/apiErrorResponse';
import { NextRequest, NextResponse } from "next/server";
import { hrService } from "@/services/hr.service";
import { verifyUser } from "@/lib/api-auth";
import { getAdminDb } from "@/lib/firebase-admin";
import { checkWritePermission } from "@/utils/permissions";

const AMOUNT_FIELDS = [
  "base_salary", "bonus", "meals", "car_allowance", "child_allowance",
  "tenure_allowance", "other_allowance", "health", "long_term_care",
  "pension", "employment", "income_tax", "local_tax", "other_deduction", "deduction", "net_pay",
];

const PAYROLL_UPDATE_WHITELIST = [
  ...AMOUNT_FIELDS, "working_days", "total_working_hours", "overtime_hours",
  "extended_hours", "night_hours", "holiday_hours", "hourly_wage", "dependents",
  "children_8_20", "withholding_rate", "status", "tax_type", "is_external",
];

const ALBA_FREE_TAX_TYPES = new Set(["FREELANCER_3_3", "FOUR_INSURANCES", "PART_TIME_EMPLOYMENT", "NONE"]);

function hasPayrollAccess(userData: any): boolean {
  if (!userData) return false;
  return userData.role === 'master' || userData.role === 'admin' || userData.rank === '대표' || userData.custom_permissions?.canViewAllPayroll === true;
}

function validateAmounts(data: Record<string, any>): string | null {
  for (const field of AMOUNT_FIELDS) {
    if (data[field] !== undefined && data[field] !== null && data[field] !== '') {
      const val = Number(data[field]);
      if (isNaN(val) || !Number.isInteger(val) || val < 0) return `금액 필드(${field})는 0 이상의 정수여야 합니다.`;
    }
  }
  return null;
}

function validateTaxOptions(data: Record<string, any>): string | null {
  if (data.children_8_20 !== undefined && data.children_8_20 !== null && data.children_8_20 !== '') {
    const val = Number(data.children_8_20);
    if (isNaN(val) || !Number.isInteger(val) || val < 0 || val > 20) return "8~20세 자녀 수는 0 이상 20 이하의 정수여야 합니다.";
  }
  if (data.withholding_rate !== undefined && data.withholding_rate !== null && data.withholding_rate !== '') {
    const val = Number(data.withholding_rate);
    if (val !== 80 && val !== 100 && val !== 120) return "원천징수 비율은 80, 100, 120 중 하나여야 합니다.";
  }
  return null;
}

async function authenticate(request: NextRequest) {
  const authResult = await verifyUser(request);
  if (authResult.error || !authResult.userData) return { uid: "", company_code: "", user_name: "", userData: null };
  const { uid, userData } = authResult;
  return { uid, company_code: userData.company_code || "", user_name: userData.user_name || userData.name || "", userData };
}

// POST: 가상 계산 명세서를 실제 Payrolls 문서로 최초 저장
export async function POST(request: NextRequest) {
  try {
    const { uid, company_code, userData } = await authenticate(request);
    if (!uid || !company_code) return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
    const adminDb = getAdminDb();
    const canWrite = await checkWritePermission(uid, company_code, "canWriteFinance", adminDb);
    if (!canWrite || !hasPayrollAccess(userData)) return NextResponse.json({ error: "급여 작성/등록 권한이 없습니다." }, { status: 403 });

    const idempotencyKey = request.headers.get("Idempotency-Key") || request.headers.get("idempotency-key");
    if (!idempotencyKey || !/^[A-Za-z0-9-]{8,64}$/.test(idempotencyKey)) {
      return NextResponse.json({ error: "유효한 Idempotency-Key 헤더(영숫자·하이픈 8~64자)가 필요합니다." }, { status: 400 });
    }

    const payrollRef = adminDb.collection("Companies").doc(company_code).collection("Payrolls").doc(idempotencyKey);
    const payrollSnap = await payrollRef.get();
    if (payrollSnap.exists) return NextResponse.json({ success: true, id: idempotencyKey, duplicated: true }, { status: 200 });

    const body = await request.json();
    const rawUid = body.employee_uid;
    const isUidEmpty = !rawUid || typeof rawUid !== "string" || rawUid.trim() === "";
    let finalEmployeeUid: string | null = null;
    let isExternal = false;

    if (isUidEmpty) {
      const hasTax = typeof body.tax_type === "string" && ALBA_FREE_TAX_TYPES.has(body.tax_type);
      const empName = typeof body.employee_name === "string" ? body.employee_name.trim() : "";
      if (hasTax && empName.length >= 1 && empName.length <= 50) {
        finalEmployeeUid = null; isExternal = true;
      } else {
        return NextResponse.json({ error: "employee_uid는 필수입니다." }, { status: 400 });
      }
    } else {
      const employee_uid = rawUid.trim();
      const compSnap = await adminDb.collection("Companies").doc(company_code).collection("Users").doc(employee_uid).get();
      let isSame = compSnap.exists;
      if (!isSame) {
        const rootSnap = await adminDb.collection("Users").doc(employee_uid).get();
        if (rootSnap.exists && rootSnap.data()?.company_code === company_code) isSame = true;
      }
      if (!isSame) return NextResponse.json({ error: "해당 회사 소속 직원이 아닙니다." }, { status: 400 });
      finalEmployeeUid = employee_uid;
    }

    const amountError = validateAmounts(body) || validateTaxOptions(body);
    if (amountError) return NextResponse.json({ error: amountError }, { status: 400 });

    const toInt = (val: any) => Math.floor(Number(val) || 0);
    const grossFields = ['base_salary', 'bonus', 'meals', 'car_allowance', 'child_allowance', 'tenure_allowance', 'other_allowance'];
    const grossAmount = grossFields.reduce((sum, k) => sum + toInt(body[k]), 0);
    const trimmedEmpName = typeof body.employee_name === "string" ? body.employee_name.trim() : "";
    const trimmedMonth = typeof body.month === "string" ? body.month.trim() : "";

    const idempotencyRef = adminDb.collection("Companies").doc(company_code).collection("IdempotentKeys").doc(idempotencyKey);
    const fpData = {
      status: "PENDING", created_at: new Date().toISOString(), created_by: uid,
      employee_uid: finalEmployeeUid, employee_name: trimmedEmpName, month: trimmedMonth, gross_amount: grossAmount,
    };

    let lockAcquired = false;
    try {
      await idempotencyRef.create(fpData);
      lockAcquired = true;
    } catch (createErr: any) {
      const isExists = createErr?.code === 6 || createErr?.code === "already-exists" ||
        String(createErr?.message).includes("ALREADY_EXISTS") || String(createErr?.message).includes("already exists");
      if (!isExists) throw createErr;
    }

    if (!lockAcquired) {
      const idDoc = await idempotencyRef.get();
      if (!idDoc.exists) return NextResponse.json({ error: "급여 등록 처리 중입니다." }, { status: 409 });
      const idData = idDoc.data() || {};
      const hasFp = idData.employee_uid !== undefined || idData.employee_name !== undefined || idData.month !== undefined || idData.gross_amount !== undefined;
      if (hasFp) {
        const match = (idData.employee_uid ?? null) === (finalEmployeeUid ?? null) &&
          (idData.employee_name ?? "") === trimmedEmpName && (idData.month ?? "") === trimmedMonth &&
          (idData.gross_amount ?? 0) === grossAmount;
        if (!match) return NextResponse.json({ error: "다른 급여에 키 재사용이 감지되었습니다." }, { status: 409 });
      }
      if (idData.status === "PENDING") return NextResponse.json({ error: "급여 등록 처리 중입니다." }, { status: 409 });
      if (idData.status === "DONE" || (!idData.status && idData.payrollId)) {
        return NextResponse.json({ success: true, id: idData.payrollId || idempotencyKey, duplicated: true }, { status: 200 });
      }
      return NextResponse.json({ error: "급여 등록 처리 중입니다." }, { status: 409 });
    }

    const payrollPayload = { ...body, employee_uid: finalEmployeeUid, ...(isExternal ? { is_external: true } : {}), created_by: uid };
    let result;
    try {
      result = await hrService.createPayroll(company_code, payrollPayload, { docId: idempotencyKey });
    } catch (payrollErr: any) {
      try { await idempotencyRef.delete(); } catch (delErr) { console.error("[IDEMPOTENCY_DELETE_ERROR]", delErr); }
      throw payrollErr;
    }

    await idempotencyRef.set({ ...fpData, status: "DONE", payrollId: result.id });
    return NextResponse.json({ success: true, id: result.id }, { status: 200 });
  } catch (error: any) {
    if (error?.status === 400) return apiError(error, '잘못된 요청입니다.', 400);
    return apiError(error);
  }
}

// PUT: 기존 Payrolls 문서 수정 저장
export async function PUT(request: NextRequest) {
  try {
    const { uid, company_code, userData } = await authenticate(request);
    if (!uid || !company_code) return NextResponse.json({ error: "Unauthorized" }, { status: 401 });

    const adminDb = getAdminDb();
    const canWrite = await checkWritePermission(uid, company_code, "canWriteFinance", adminDb);
    if (!canWrite || !hasPayrollAccess(userData)) return NextResponse.json({ error: "급여 수정 권한이 없습니다." }, { status: 403 });

    const body = await request.json();
    const { payrollId, ...updateFields } = body;
    if (!payrollId) return NextResponse.json({ error: "payrollId가 필요합니다." }, { status: 400 });

    const payrollRef = adminDb.collection("Companies").doc(company_code).collection("Payrolls").doc(payrollId);
    const payrollSnap = await payrollRef.get();
    if (!payrollSnap.exists) return NextResponse.json({ error: "급여 명세서를 찾을 수 없습니다." }, { status: 404 });
    if (payrollSnap.data()?.status === "PAID") return NextResponse.json({ error: "지급 완료된 급여 명세서는 수정할 수 없습니다." }, { status: 409 });

    const amountError = validateAmounts(updateFields) || validateTaxOptions(updateFields);
    if (amountError) return NextResponse.json({ error: amountError }, { status: 400 });

    const safeUpdateFields: Record<string, any> = {};
    for (const key of PAYROLL_UPDATE_WHITELIST) {
      if (Object.prototype.hasOwnProperty.call(updateFields, key)) safeUpdateFields[key] = updateFields[key];
    }

    await payrollRef.update(safeUpdateFields);
    return NextResponse.json({ success: true }, { status: 200 });
  } catch (error: any) {
    return apiError(error);
  }
}
