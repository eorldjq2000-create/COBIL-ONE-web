import { apiError } from '@/lib/apiErrorResponse'; import { vatOf } from '@/lib/sales/orderAmounts';
import { NextResponse, NextRequest } from 'next/server';
import { getAdminDb } from '@/lib/firebase-admin';
import { FieldValue } from 'firebase-admin/firestore';
import { verifyUser } from '@/lib/api-auth';
import { checkWritePermission } from '@/utils/permissions';
import { toKstDateString } from '@/lib/kst';
import { getPostingMode, resolveEntryStatus } from '@/lib/finance/postingMode';
import { JournalEntrySchema, assertBalanced } from '@/validators/journalEntry.schema';
import { ensureAccount135 } from '@/lib/finance/ensureAccount135';
import { assertMonthOpen, AccountingMonthLockedError, AccountingMonthFormatError } from '@/lib/finance/monthLock';
import { buildVatPayable } from '@/lib/finance/supplierLedger';
import { docBranchUid } from '@/lib/branch/docBranch';
import { emitWebhook } from '@/lib/webhooks/emitWebhook';

export async function POST(request: NextRequest) {
  try {
    const authResult = await verifyUser(request);
    if (authResult.status !== 200 || !authResult.uid || !authResult.userData?.company_code) {
      return NextResponse.json({ error: authResult.error || 'Unauthorized' }, { status: authResult.status !== 200 ? authResult.status : 401 });
    }
    const { uid, userData } = authResult;
    const company_code = userData.company_code;

    const adminDb = getAdminDb();

    // 권한 검증: canWriteFinance (대표/관리자 또는 canWriteFinance)
    const isMasterOrAdmin = userData.role === 'master' || userData.role === 'admin';
    const canWrite = isMasterOrAdmin || (await checkWritePermission(uid, company_code, 'canWriteFinance', adminDb));
    if (!canWrite) {
      return NextResponse.json({ error: '재무/회계 쓰기 권한이 없습니다. (권한: canWriteFinance)' }, { status: 403 });
    }

    const data = await request.json();
    const { cc, type, client, supply_amount, date } = data;
    const clientId = data.client_id || data.clientId;

    // Cross-tenant IDOR 방어: 클라이언트가 보낸 cc가 세션의 company_code와 다르면 즉시 차단
    if (cc && cc !== company_code) {
      return NextResponse.json({ error: 'Forbidden: Company code mismatch' }, { status: 403 });
    }

    if (supply_amount === undefined || supply_amount === null || isNaN(Number(supply_amount))) {
      return NextResponse.json({ error: 'Missing required fields' }, { status: 400 });
    }

    const isPurchase = type === '매입';
    const companyDocRef = adminDb.collection('Companies').doc(company_code);
    let resolvedClientName = client ? String(client).trim() : '';
    let validatedClientId: string | null = null;

    if (isPurchase) {
      if (!clientId || typeof clientId !== 'string' || !clientId.trim()) {
        return NextResponse.json({
          error: '매입 세금계산서는 거래처 ID(client_id)가 필수입니다.',
          code: 'CLIENT_ID_REQUIRED',
        }, { status: 400 });
      }
      const clientSnap = await companyDocRef.collection('Clients').doc(clientId.trim()).get();
      if (!clientSnap.exists) {
        return NextResponse.json({
          error: '유효한 거래처를 찾을 수 없습니다.',
          code: 'CLIENT_NOT_FOUND',
        }, { status: 400 });
      }
      validatedClientId = clientId.trim();
      if (!resolvedClientName) resolvedClientName = String(clientSnap.data()?.client_name || '').trim();
    } else if (!resolvedClientName) {
      return NextResponse.json({ error: 'Missing required fields' }, { status: 400 });
    }

    const sup = Number(supply_amount);
    // 공급가·세액을 서버에서 재계산 (세액 = 공급가 * 0.1 원 단위 반올림)
    const tax = vatOf(sup);
    const invoiceDate = date || toKstDateString();

    const invoiceRef = companyDocRef.collection('TaxInvoices').doc();
    const batch = adminDb.batch();

    const branch_uid = docBranchUid({ actor: userData, source: {} });

    const invoiceData: Record<string, any> = {
      type: type || '매출',
      client: resolvedClientName,
      supply_amount: sup,
      tax_amount: tax,
      date: invoiceDate,
      status: 'ISSUE_PENDING',
      app_no: '',
      created_at: FieldValue.serverTimestamp(),
      created_by: uid,
      branch_uid,
    };
    if (validatedClientId) {
      invoiceData.client_id = validatedClientId;
    } else if (isPurchase) {
      invoiceData.ledger_skipped_reason = 'SUPPLIER_MISSING';
    }

    if (isPurchase && tax > 0) {
      await assertMonthOpen(adminDb, company_code, invoiceDate);
      await ensureAccount135(adminDb, company_code);
      const postingMode = await getPostingMode(adminDb, company_code);
      const journalRef = companyDocRef.collection('JournalEntries').doc();
      const journalData = {
        type: 'MANUAL' as const,
        date: invoiceDate,
        total_amount: tax,
        description: `[매입 부가세] ${resolvedClientName}`,
        source: 'PURCHASE_VAT',
        source_doc_id: invoiceRef.id,
        status: resolveEntryStatus(postingMode, 'AUTO'),
        client_id: validatedClientId || null,
        client_name: resolvedClientName || null,
        lines: [
          { account_code: '135', account_name: '부가세대급금', debit: tax, credit: 0, memo: `[매입 부가세] ${resolvedClientName}` },
          { account_code: '251', account_name: '외상매입금', debit: 0, credit: tax, memo: `[매입 부가세] ${resolvedClientName}` },
        ],
        created_at: new Date().toISOString(),
        created_by: uid,
        branch_uid,
      };
      JournalEntrySchema.parse(journalData);
      assertBalanced(journalData);
      invoiceData.journal_id = journalRef.id;
      batch.set(journalRef, journalData);

      if (validatedClientId) {
        const vatPayable = buildVatPayable({
          invoiceId: invoiceRef.id,
          taxAmount: tax,
          supplierId: validatedClientId,
          supplierName: resolvedClientName,
          invoiceDate,
          journalId: journalRef.id,
          uid,
        });
        if ('data' in vatPayable) {
          batch.set(companyDocRef.collection('supplierPayables').doc(vatPayable.id), vatPayable.data);
        }
      }
    }

    batch.set(invoiceRef, invoiceData);
    await batch.commit();

    emitWebhook(company_code, 'tax_invoice.registered', invoiceRef.id, {
      id: invoiceRef.id,
      type: invoiceData.type,
      date: invoiceData.date,
      client_id: validatedClientId || (clientId ? String(clientId).trim() : null),
      client_name: resolvedClientName,
      supply_amount: sup,
      tax_amount: tax,
      status: 'ISSUE_PENDING',
      nts_transmitted: false,
    });

    return NextResponse.json({ success: true, id: invoiceRef.id, status: 'ISSUE_PENDING' });

  } catch (error: unknown) {
    if (error instanceof AccountingMonthLockedError) {
      return NextResponse.json({ error: error.message, code: error.code }, { status: error.status });
    }
    if (error instanceof AccountingMonthFormatError) {
      return NextResponse.json({ error: error.message, code: error.code }, { status: error.status });
    }
    return apiError(error);
  }
}
