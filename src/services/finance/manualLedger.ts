import crypto from 'crypto';
import type { Firestore } from 'firebase-admin/firestore';
import { assertStrictKstDate } from '@/lib/finance/strictDate';
import { assertMonthOpen } from '@/lib/finance/monthLock';
import { assertBalanced, type JournalLine } from '@/validators/journalEntry.schema';

export type ManualLedgerKind = 'SALE' | 'COLLECTION' | 'OPENING_AR' | 'PURCHASE' | 'PAYMENT' | 'OPENING_AP';

export interface ManualLedgerInput {
  side: 'AR' | 'AP';
  kind: ManualLedgerKind;
  client_id: string;
  amount: number;
  date: string;
  memo?: string;
  account_code?: string;
  supply?: number;
  vat?: number;
}

export class ManualLedgerError extends Error {
  status: number;
  code: string;
  constructor(message: string, status: number, code: string) {
    super(message);
    this.name = 'ManualLedgerError';
    this.status = status;
    this.code = code;
  }
}

function canonicalHash(obj: Record<string, unknown>): string {
  const keys = Object.keys(obj).sort();
  const canonical = '{' + keys.map(k => `${JSON.stringify(k)}:${JSON.stringify(obj[k])}`).join(',') + '}';
  return crypto.createHash('sha256').update(canonical).digest('hex');
}

export async function processManualLedger(
  db: Firestore,
  company_code: string,
  uid: string,
  idempotencyKey: string,
  input: ManualLedgerInput
) {
  if (!idempotencyKey || !/^[A-Za-z0-9_-]{8,64}$/.test(idempotencyKey)) {
    throw new ManualLedgerError('유효한 Idempotency-Key 헤더(8~64자)가 필요합니다.', 400, 'IDEMPOTENCY_KEY_REQUIRED');
  }

  if (input.side !== 'AR' && input.side !== 'AP') {
    throw new ManualLedgerError('side는 AR 또는 AP 여야 합니다.', 400, 'INVALID_SIDE');
  }

  const validKinds: Record<'AR' | 'AP', ManualLedgerKind[]> = {
    AR: ['SALE', 'COLLECTION', 'OPENING_AR'],
    AP: ['PURCHASE', 'PAYMENT', 'OPENING_AP'],
  };
  if (!validKinds[input.side].includes(input.kind)) {
    throw new ManualLedgerError(`해당 side(${input.side})에서 유효하지 않은 kind(${input.kind})입니다.`, 400, 'INVALID_KIND');
  }

  if (!Number.isSafeInteger(input.amount) || input.amount <= 0) {
    throw new ManualLedgerError('금액은 양의 정수여야 합니다.', 400, 'INVALID_AMOUNT');
  }

  assertStrictKstDate(input.date);

  const reqHash = canonicalHash({
    side: input.side, kind: input.kind, client_id: input.client_id,
    amount: input.amount, date: input.date, memo: input.memo || '',
    account_code: input.account_code || '',
  });

  const isOpening = input.kind === 'OPENING_AR' || input.kind === 'OPENING_AP';
  const ledgerId = isOpening ? `OPN_${idempotencyKey}` : `MAN_${idempotencyKey}`;
  const journalId = isOpening ? null : `JOURNAL_MAN_${idempotencyKey}`;

  return await db.runTransaction(async (tx) => {
    const idempRef = db.collection('Companies').doc(company_code).collection('System_Idempotency_Logs').doc(idempotencyKey);
    const idempSnap = await tx.get(idempRef);

    if (idempSnap.exists) {
      const data = idempSnap.data() as { request_hash?: string; ledger_id?: string; journal_id?: string | null } | undefined;
      if (data?.request_hash && data.request_hash !== reqHash) {
        throw new ManualLedgerError('동일한 멱등키에 다른 요청 본문이 전송되었습니다.', 409, 'IDEMPOTENCY_KEY_REUSED');
      }
      return { idempotent: true, ledger_id: data?.ledger_id, journal_id: data?.journal_id };
    }

    const clientRef = db.collection('Companies').doc(company_code).collection('Clients').doc(input.client_id);
    const clientSnap = await tx.get(clientRef);
    if (!clientSnap.exists) {
      throw new ManualLedgerError('거래처를 찾을 수 없습니다.', 404, 'CLIENT_NOT_FOUND');
    }
    const clientData = clientSnap.data() as { company_code?: string; client_name?: string } | undefined;
    if (clientData?.company_code && clientData.company_code !== company_code) {
      throw new ManualLedgerError('거래처를 찾을 수 없습니다.', 404, 'CLIENT_NOT_FOUND');
    }
    const clientName = clientData?.client_name || '';

    await assertMonthOpen(db, company_code, input.date, tx);

    const now = new Date().toISOString();
    let ledgerRef: FirebaseFirestore.DocumentReference;
    let ledgerData: Record<string, unknown>;

    if (input.side === 'AR') {
      ledgerRef = db.collection('Companies').doc(company_code).collection('clientReceivables').doc(ledgerId);
      const isCredit = input.kind === 'COLLECTION';
      ledgerData = {
        type: isCredit ? 'COLLECTION' : 'SALE',
        amount: isCredit ? -input.amount : input.amount,
        ref_type: isOpening ? 'OPENING' : 'MANUAL',
        ref_id: idempotencyKey,
        client_id: input.client_id,
        client_name: clientName,
        occurred_at: input.date,
        memo: input.memo || '',
        allocated_amount: 0,
        branch_id: '',
        journal_id: journalId,
        created_by: uid,
        created_at: now,
      };
    } else {
      ledgerRef = db.collection('Companies').doc(company_code).collection('supplierPayables').doc(ledgerId);
      const isCredit = input.kind === 'PAYMENT';
      ledgerData = {
        type: isCredit ? 'PAYMENT' : 'PURCHASE',
        amount: isCredit ? -input.amount : input.amount,
        account_code: input.account_code || '251',
        ref_type: isOpening ? 'OPENING' : 'MANUAL',
        ref_id: idempotencyKey,
        supplier_id: input.client_id,
        supplier_name: clientName,
        occurred_at: input.date,
        memo: input.memo || '',
        allocated_amount: 0,
        branch_id: '',
        journal_id: journalId,
        created_by: uid,
        created_at: now,
      };
    }

    let journalData: Record<string, unknown> | null = null;
    let journalRef: FirebaseFirestore.DocumentReference | null = null;

    if (!isOpening && journalId) {
      journalRef = db.collection('Companies').doc(company_code).collection('JournalEntries').doc(journalId);
      const lines: JournalLine[] = [];
      const memo = input.memo || `${clientName} ${input.kind}`;

      if (input.kind === 'SALE') {
        lines.push({ account_code: '108', account_name: '외상매출금', debit: input.amount, credit: 0, memo });
        lines.push({ account_code: '401', account_name: '매출', debit: 0, credit: input.amount, memo });
      } else if (input.kind === 'COLLECTION') {
        lines.push({ account_code: '103', account_name: '보통예금', debit: input.amount, credit: 0, memo });
        lines.push({ account_code: '108', account_name: '외상매출금', debit: 0, credit: input.amount, memo });
      } else if (input.kind === 'PURCHASE') {
        const apAccount = input.account_code || '251';
        lines.push({ account_code: apAccount === '253' ? '830' : '146', account_name: '비용/원재료', debit: input.amount, credit: 0, memo });
        lines.push({ account_code: apAccount, account_name: apAccount === '253' ? '미지급금' : '외상매입금', debit: 0, credit: input.amount, memo });
      } else if (input.kind === 'PAYMENT') {
        const apAccount = input.account_code || '251';
        lines.push({ account_code: apAccount, account_name: apAccount === '253' ? '미지급금' : '외상매입금', debit: input.amount, credit: 0, memo });
        lines.push({ account_code: '103', account_name: '보통예금', debit: 0, credit: input.amount, memo });
      }

      assertBalanced({ lines, total_amount: input.amount });

      journalData = {
        type: 'MANUAL', date: input.date, total_amount: input.amount,
        description: memo, status: 'POSTED', client_id: input.client_id,
        client_name: clientName, lines, source: 'MANUAL_LEDGER',
        source_doc_id: ledgerId, created_by: uid, created_at: now,
      };
    }

    tx.set(ledgerRef, ledgerData);
    if (journalRef && journalData) tx.set(journalRef, journalData);
    tx.set(idempRef, {
      request_hash: reqHash, ledger_id: ledgerId,
      journal_id: journalId, created_at: now, uid,
    });

    return { idempotent: false, ledger_id: ledgerId, journal_id: journalId, item: ledgerData };
  });
}
