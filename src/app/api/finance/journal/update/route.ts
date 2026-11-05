import { NextRequest, NextResponse } from "next/server";
import { adminDb } from "@/lib/firebaseAdmin";
import { verifyUser } from "@/lib/api-auth";
import { checkWritePermission } from "@/utils/permissions";
import { apiError } from "@/lib/apiErrorResponse";
import { assertMonthOpen, AccountingMonthLockedError } from "@/lib/finance/monthLock";
import { JournalEntrySchema } from "@/validators/journalEntry.schema";
import {
  claimInTx,
  recordInTx,
  hashRequestBody,
  IdempotencyKeyInvalidError,
  IdempotencyKeyReusedError,
} from "@/lib/idempotency/claimKey";

const ALLOWED_KEYS = [
  'date', 'description', 'lines', 'client', 'client_id', 'client_name',
  'project', 'project_id', 'project_name', 'type',
  'paymentMethod', 'method', 'category', 'memo', 'notes', 'receipt_url', 'version'
];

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

    const isMasterOrAdmin = userData.role === 'master' || userData.role === 'admin';
    const canWrite = isMasterOrAdmin || await checkWritePermission(uid, company_code, 'canWriteFinance', adminDb);
    if (!canWrite) {
      return NextResponse.json({ error: "재무/회계 수정 권한이 없습니다. (권한: canWriteFinance)" }, { status: 403 });
    }

    const sanitizedPayload: Record<string, any> = {};
    for (const key of ALLOWED_KEYS) {
      if (payload[key] !== undefined) {
        sanitizedPayload[key] = payload[key];
      }
    }

    if (payload.lines === null) {
      return NextResponse.json({ error: "전표 분개 라인이 올바르지 않습니다." }, { status: 400 });
    }

    if (sanitizedPayload.lines !== undefined && sanitizedPayload.lines !== null) {
      if (!Array.isArray(sanitizedPayload.lines) || sanitizedPayload.lines.length === 0) {
        return NextResponse.json({ error: "전표 분개 라인이 올바르지 않습니다." }, { status: 400 });
      }
      const parsedLines = JournalEntrySchema.shape.lines.safeParse(sanitizedPayload.lines);
      if (!parsedLines.success || !parsedLines.data || parsedLines.data.length === 0) {
        const errorMsg = !parsedLines.success ? parsedLines.error.issues[0]?.message : "전표 분개 라인이 올바르지 않습니다.";
        return NextResponse.json({ error: errorMsg || "전표 분개 라인이 올바르지 않습니다." }, { status: 400 });
      }
      const lines = parsedLines.data;
      sanitizedPayload.lines = lines;
      const sumDebit = lines.reduce((acc: number, l: any) => acc + (Number(l.debit) || 0), 0);
      const sumCredit = lines.reduce((acc: number, l: any) => acc + (Number(l.credit) || 0), 0);
      if (sumDebit !== sumCredit) {
        return NextResponse.json({ error: "차변과 대변 합계가 일치하지 않습니다." }, { status: 400 });
      }
      sanitizedPayload.total_amount = sumDebit;
    }

    let bodyHash = '';
    if (!idempotencyKey) {
      console.warn('[idem-missing] finance/journal/update');
    } else {
      bodyHash = hashRequestBody({ id, sanitizedPayload });
    }

    const docRef = adminDb.collection("Companies").doc(company_code).collection("JournalEntries").doc(id);

    const txResult = await adminDb.runTransaction(async (transaction: any) => {
      let claimRef: any = null;
      if (idempotencyKey) {
        const claimResult = await claimInTx(transaction, adminDb, {
          cc: company_code,
          uid,
          scope: 'journal-update',
          key: String(idempotencyKey),
          bodyHash,
        });
        if ('replay' in claimResult) {
          return { message: "Already processed" };
        }
        claimRef = claimResult.claim;
      }

      const docSnapshot = await transaction.get(docRef);
      if (!docSnapshot.exists) {
        const notFoundErr: any = new Error("Journal entry not found");
        notFoundErr.status = 404;
        throw notFoundErr;
      }

      const existingData = docSnapshot.data() || {};
      const existingVersion = typeof existingData.version === 'number' ? existingData.version : 0;

      if (
        existingData.status === 'APPROVED' ||
        (existingData.status === 'POSTED' && (existingData.date || sanitizedPayload.date))
      ) {
        const immutableErr = new Error("확정된 전표는 수정할 수 없습니다. 역분개 후 새 전표를 만드세요");
        Object.assign(immutableErr, { status: 409, code: 'POSTED_ENTRY_IMMUTABLE' });
        throw immutableErr;
      }

      if (existingData.date) {
        await assertMonthOpen(adminDb, company_code, String(existingData.date), transaction);
      }
      if (sanitizedPayload.date && sanitizedPayload.date !== existingData.date) {
        await assertMonthOpen(adminDb, company_code, String(sanitizedPayload.date), transaction);
      }

      const requestedVersion = typeof sanitizedPayload.version === 'number' ? sanitizedPayload.version : 0;
      if (requestedVersion !== existingVersion) {
        const conflictError: any = new Error("Data conflict detected");
        conflictError.status = 409;
        conflictError.serverData = existingData;
        throw conflictError;
      }

      const newVersion = existingVersion + 1;

      transaction.set(docRef, {
        ...sanitizedPayload,
        version: newVersion,
        updated_at: new Date().toISOString(),
        last_modified_by: userData.displayName || userData.email || "Unknown"
      }, { merge: true });

      if (claimRef) {
        recordInTx(transaction, claimRef, {
          bodyHash,
          response: { message: "Already processed", version: newVersion },
        });
      }

      return { message: "Journal updated successfully", version: newVersion };
    });

    return NextResponse.json(txResult, { status: 200 });
  } catch (error: any) {
    if (error instanceof IdempotencyKeyInvalidError || error?.code === 'IDEMPOTENCY_KEY_INVALID') {
      return NextResponse.json({ error: 'Invalid idempotency key', code: 'IDEMPOTENCY_KEY_INVALID' }, { status: 400 });
    }
    if (error instanceof IdempotencyKeyReusedError || error?.code === 'IDEMPOTENCY_KEY_REUSED') {
      return NextResponse.json({ error: 'Idempotency key reused with different payload', code: 'IDEMPOTENCY_KEY_REUSED' }, { status: 409 });
    }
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
