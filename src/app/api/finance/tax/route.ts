import { apiError } from '@/lib/apiErrorResponse';
import { NextResponse, NextRequest } from 'next/server';
import { getAdminDb } from '@/lib/firebase-admin';
import { FieldValue } from 'firebase-admin/firestore';
import { verifyUser } from '@/lib/api-auth';
import { checkWritePermission } from '@/utils/permissions';
import { toKstDateString } from '@/lib/kst';
import { getPostingMode, resolveEntryStatus } from '@/lib/finance/postingMode';
import { JournalEntrySchema, assertBalanced } from '@/validators/journalEntry.schema';

export async function POST(request: NextRequest) {
  try {
    const authResult = await verifyUser(request);
    if (authResult.status !== 200 || !authResult.uid || !authResult.userData?.company_code) {
      return NextResponse.json({ error: authResult.error || 'Unauthorized' }, { status: authResult.status || 401 });
    }
    const { uid, userData } = authResult;
    const company_code = userData.company_code;

    const adminDb = getAdminDb();

    // 권한 검증: canWriteFinance (대표/관리자 또는 canWriteFinance)
    const isMasterOrAdmin = userData.role === 'master' || userData.role === 'admin';
    const canWrite = isMasterOrAdmin || await checkWritePermission(uid, company_code, 'canWriteFinance', adminDb);
    if (!canWrite) {
      return NextResponse.json({ error: '재무/회계 쓰기 권한이 없습니다. (권한: canWriteFinance)' }, { status: 403 });
    }

    const data = await request.json();
    const { cc, type, client, supply_amount, date } = data;

    // Cross-tenant IDOR 방어: 클라이언트가 보낸 cc가 세션의 company_code와 다르면 즉시 차단
    if (cc && cc !== company_code) {
      return NextResponse.json({ error: 'Forbidden: Company code mismatch' }, { status: 403 });
    }

    if (!client || supply_amount === undefined || supply_amount === null || isNaN(Number(supply_amount))) {
      return NextResponse.json({ error: 'Missing required fields' }, { status: 400 });
    }

    const sup = Number(supply_amount);
    // 공급가·세액을 서버에서 재계산 (세액 = 공급가 * 0.1 원 단위 반올림)
    const tax = Math.round(sup * 0.1);
    const invoiceDate = date || toKstDateString();
    const clientName = String(client).trim();

    // 회사 코드에 세금계산서 등록 (검증된 company_code 사용)
    const companyDocRef = adminDb.collection('Companies').doc(company_code);
    const invoiceRef = companyDocRef.collection('TaxInvoices').doc();
    const batch = adminDb.batch();

    const invoiceData: Record<string, any> = {
      type: type || '매출',
      client: clientName,
      supply_amount: sup,
      tax_amount: tax,
      date: invoiceDate,
      status: 'ISSUE_PENDING',
      app_no: '',
      created_at: FieldValue.serverTimestamp(),
      created_by: uid,
    };

    if (type === '매입' && tax > 0) {
      try {
        await companyDocRef.collection('Accounts').doc('135').create({
          code: '135', name: '부가세대급금', type: 'ASSET', description: '부가세대급금 계정',
          is_default: true, active: true, created_at: new Date(),
        });
      } catch (accErr: any) {
        const msg = String(accErr?.message || '');
        const code = accErr?.code;
        if (code !== 6 && code !== 'ALREADY_EXISTS' && !msg.includes('ALREADY_EXISTS') && !msg.toLowerCase().includes('already exists')) {
          console.warn(`[tax route] Accounts/135 생성 경고: ${accErr?.message || accErr}`);
        }
      }
      const postingMode = await getPostingMode(adminDb, company_code);
      const journalRef = companyDocRef.collection('JournalEntries').doc();
      const journalData = {
        type: 'MANUAL' as const,
        date: invoiceDate,
        total_amount: tax,
        description: `[매입 부가세] ${clientName}`,
        source: 'PURCHASE_VAT',
        source_doc_id: invoiceRef.id,
        status: resolveEntryStatus(postingMode, 'AUTO'),
        lines: [
          { account_code: '135', account_name: '부가세대급금', debit: tax, credit: 0, memo: `[매입 부가세] ${clientName}` },
          { account_code: '251', account_name: '외상매입금', debit: 0, credit: tax, memo: `[매입 부가세] ${clientName}` },
        ],
        created_at: new Date().toISOString(),
        created_by: uid,
      };
      JournalEntrySchema.parse(journalData);
      assertBalanced(journalData);
      invoiceData.journal_id = journalRef.id;
      batch.set(journalRef, journalData);
    }

    batch.set(invoiceRef, invoiceData);
    await batch.commit();

    return NextResponse.json({ success: true, id: invoiceRef.id, status: 'ISSUE_PENDING' });

  } catch (error: any) {
    return apiError(error);
  }
}
