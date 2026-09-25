import { NextRequest, NextResponse } from "next/server";
import { getAdminDb } from "@/lib/firebase-admin";
import { verifyUser } from "@/lib/api-auth";
import { QuickExpenseInputSchema, processQuickExpense } from "@/services/budget/quickExpense";

export async function POST(request: NextRequest) {
  try {
    const auth = await verifyUser(request);
    if (auth.error || !auth.uid || !auth.userData) {
      return NextResponse.json({ error: auth.error || 'Unauthorized' }, { status: auth.status || 401 });
    }

    const uid = auth.uid;
    const userData = auth.userData;
    const company_code = userData.company_code;

    if (!company_code) {
      return NextResponse.json({ error: "회사 코드가 없습니다." }, { status: 400 });
    }

    const body = await request.json();
    const parsed = QuickExpenseInputSchema.safeParse(body);
    if (!parsed.success) {
      return NextResponse.json({ error: "입력값이 올바르지 않습니다.", details: parsed.error.issues }, { status: 400 });
    }

    const adminDb = getAdminDb();
    const result = await processQuickExpense(adminDb, company_code, uid, userData, parsed.data);

    return NextResponse.json(result, { status: 200 });
  } catch (error: any) {
    const status = error.status || error.statusCode || 500;
    if (status === 400) {
      const code = error.code || 'BAD_REQUEST';
      const msg = code === 'RECEIPT_INVALID' ? '영수증 파일 주소가 올바르지 않습니다.'
        : code === 'INVALID_DATE' ? '사용일은 오늘 이후일 수 없습니다.'
        : code === 'DEPARTMENT_REQUIRED' ? '부서를 선택해 주세요'
        : '입력값이 올바르지 않습니다.';
      return NextResponse.json({ error: msg, code }, { status: 400 });
    }
    if (status === 403) {
      return NextResponse.json({ error: '소속 부서만 선택할 수 있습니다', code: error.code || 'FORBIDDEN' }, { status: 403 });
    }
    if (status === 404) {
      return NextResponse.json({ error: '부서를 찾을 수 없습니다', code: error.code || 'NOT_FOUND' }, { status: 404 });
    }
    if (status === 409) {
      if (error.code === 'QUICK_EXPENSE_IN_PROGRESS') {
        return NextResponse.json({ error: '이미 처리 중인 요청입니다. 잠시 후 다시 시도하세요.', code: error.code }, { status: 409 });
      }
      return NextResponse.json({ error: '예산 한도가 초과되었습니다', code: error.code || 'CONFLICT' }, { status: 409 });
    }
    return NextResponse.json({ error: '간이지출 처리 중 오류가 발생했습니다.', code: error.code }, { status: 500 });
  }
}
