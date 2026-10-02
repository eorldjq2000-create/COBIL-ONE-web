import { NextRequest, NextResponse } from "next/server";
import { adminDb } from "@/lib/firebaseAdmin";
import { verifyUser } from "@/lib/api-auth";
import { checkWritePermission } from "@/utils/permissions";
import { apiError } from "@/lib/apiErrorResponse";
import { assertMonthOpen, AccountingMonthLockedError } from "@/lib/finance/monthLock";

export async function POST(req: NextRequest) {
  try {
    const { company_code: raw_company_code, id, payload, idempotencyKey } = await req.json();

    const { uid, userData, status, error } = await verifyUser(req);
    if (status !== 200 || !userData) {
      return NextResponse.json({ error: error || "Unauthorized" }, { status: 401 });
    }
    
    const company_code = userData.company_code;

    if (!company_code || !id || !payload) {
      return NextResponse.json({ error: "Missing required fields" }, { status: 400 });
    }
    
    if (raw_company_code && raw_company_code !== company_code) {
      console.warn(`[SECURITY] BOLA Attack detected: User ${uid} tried to update journal for company ${raw_company_code} but belongs to ${company_code}`);
    }

    // 대표 또는 canWriteFinance 권한자만 수정 가능 (403)
    const isMasterOrAdmin = userData.role === 'master' || userData.role === 'admin';
    const canWrite = isMasterOrAdmin || await checkWritePermission(uid, company_code, 'canWriteFinance', adminDb);
    if (!canWrite) {
      return NextResponse.json({ error: "재무/회계 수정 권한이 없습니다. (권한: canWriteFinance)" }, { status: 403 });
    }

    // [멱등성 검증 - idempotencyKey가 전달된 경우 사전 확인]
    if (idempotencyKey) {
      const lockRef = adminDb.collection("IdempotencyKeys").doc(idempotencyKey);
      const lockDoc = await lockRef.get();
      if (lockDoc.exists) {
        return NextResponse.json({ message: "Already processed" }, { status: 200 });
      }
    }

    // payload 는 허용 필드만 (status, company_code, created_by 등 주입 방어)
    const allowedKeys = [
      'date',
      'description',
      'lines',
      'client',
      'client_id',
      'client_name',
      'project',
      'project_id',
      'project_name',
      'type',
      'total_amount',
      'paymentMethod',
      'method',
      'category',
      'memo',
      'notes',
      'receipt_url',
      'version'
    ];

    const sanitizedPayload: Record<string, any> = {};
    for (const key of allowedKeys) {
      if (payload[key] !== undefined) {
        sanitizedPayload[key] = payload[key];
      }
    }

    // lines 가 있으면 차대 합계 일치 검증
    if (sanitizedPayload.lines !== undefined && sanitizedPayload.lines !== null) {
      const lines = sanitizedPayload.lines;
      if (!Array.isArray(lines) || lines.length === 0) {
        return NextResponse.json({ error: "전표 분개 라인이 올바르지 않습니다." }, { status: 400 });
      }
      const sumDebit = lines.reduce((acc: number, l: any) => acc + (Number(l.debit) || 0), 0);
      const sumCredit = lines.reduce((acc: number, l: any) => acc + (Number(l.credit) || 0), 0);
      if (sumDebit !== sumCredit) {
        return NextResponse.json({ error: "차변과 대변 합계가 일치하지 않습니다." }, { status: 400 });
      }
      if (sanitizedPayload.total_amount !== undefined && Number(sanitizedPayload.total_amount) !== sumDebit) {
        sanitizedPayload.total_amount = sumDebit;
      }
    }

    const docRef = adminDb
      .collection("Companies")
      .doc(company_code)
      .collection("JournalEntries")
      .doc(id);

    await adminDb.runTransaction(async (transaction: any) => {
      const docSnapshot = await transaction.get(docRef);
      if (!docSnapshot.exists) {
        const notFoundErr: any = new Error("Journal entry not found");
        notFoundErr.status = 404;
        throw notFoundErr;
      }

      const existingData = docSnapshot.data() || {};

      // 승인(APPROVED) 또는 확정(POSTED) 전표 수정 잠금 -> 409 POSTED_ENTRY_IMMUTABLE
      if (
        existingData.status === 'APPROVED' ||
        (existingData.status === 'POSTED' && (existingData.date || sanitizedPayload.date))
      ) {
        const immutableErr = new Error("확정된 전표는 수정할 수 없습니다. 역분개 후 새 전표를 만드세요");
        Object.assign(immutableErr, { status: 409, code: 'POSTED_ENTRY_IMMUTABLE' });
        throw immutableErr;
      }

      // 기존 전표 date 월과 새 date 월 둘 다 검사
      if (existingData.date) {
        await assertMonthOpen(adminDb, company_code, String(existingData.date), transaction);
      }
      if (sanitizedPayload.date && sanitizedPayload.date !== existingData.date) {
        await assertMonthOpen(adminDb, company_code, String(sanitizedPayload.date), transaction);
      }
      
      // Optimistic Locking: version 대조
      if (typeof sanitizedPayload.version === 'number' && typeof existingData.version === 'number') {
        if (sanitizedPayload.version !== existingData.version) {
          const conflictError: any = new Error("Data conflict detected");
          conflictError.status = 409;
          conflictError.serverData = existingData;
          throw conflictError;
        }
      }

      transaction.set(docRef, {
        ...sanitizedPayload,
        version: (existingData.version || 0) + 1,
        updated_at: new Date().toISOString(),
        last_modified_by: userData.displayName || userData.email || "Unknown"
      }, { merge: true });
    });

    if (idempotencyKey) {
      const lockRef = adminDb.collection("IdempotencyKeys").doc(idempotencyKey);
      await lockRef.set({
        created_at: new Date().toISOString(),
        action: "finance_journal_update"
      });
    }

    return NextResponse.json({ message: "Journal updated successfully" }, { status: 200 });
  } catch (error: any) {
    if (error instanceof AccountingMonthLockedError || error?.code === 'ACCOUNTING_MONTH_LOCKED') {
      return NextResponse.json(
        { error: `${error.month}은 회계 마감된 달입니다`, code: 'ACCOUNTING_MONTH_LOCKED' },
        { status: 409 }
      );
    }
    if (error?.code === 'POSTED_ENTRY_IMMUTABLE') {
      return NextResponse.json(
        { error: error.message, code: 'POSTED_ENTRY_IMMUTABLE' },
        { status: 409 }
      );
    }
    if (error.status === 409) {
      return NextResponse.json({ error: error.message, serverData: error.serverData }, { status: 409 });
    }
    if (error.status === 404) {
      return NextResponse.json({ error: error.message }, { status: 404 });
    }
    return apiError(error);
  }
}
