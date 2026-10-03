import { JournalEntrySchema, assertBalanced } from '@/validators/journalEntry.schema';
import { findAccount } from '@/lib/finance/accountChart';
import { buildCollectionJournal, buildCollectionLedger } from '@/services/sales/clientLedger';

export type BankTemplate = 'COLLECTION' | 'SUPPLIER_PAYMENT' | 'EXPENSE';
export const TEMPLATE_DIRECTION = {
  COLLECTION: 'DEPOSIT', SUPPLIER_PAYMENT: 'WITHDRAWAL', EXPENSE: 'WITHDRAWAL',
} as const;

type Status = 'DRAFT' | 'POSTED';
interface Base { txId: string; amount: number; date: string; status: Status; uid: string; bankAccountId: string; memo?: string }
type Line = { account_code: string; account_name: string; debit: number; credit: number; memo: string };

/** 비용 계정(8xx) 중 계정표에 있는 것만 허용 */
export function isExpenseAccount(code: string): boolean {
  return code.startsWith('8') && findAccount(code)?.category === '비용';
}

/** 이 배치가 만드는 101·103 분개에 계좌를 심고, 후보 조회용 순액 키를 단다(REVIEW #3·#15) */
function finish(base: Base, lines: Line[], extra: Record<string, unknown>) {
  const bankNet = lines.filter((l) => l.account_code === '103').reduce((s, l) => s + l.debit - l.credit, 0);
  const entry = {
    type: 'MANUAL' as const, date: base.date, total_amount: base.amount, status: base.status,
    source: 'BANK', source_doc_id: base.txId, bank_tx_id: base.txId, bank_account_id: base.bankAccountId,
    reconcile_amount_key: String(bankNet), created_at: new Date().toISOString(), created_by: base.uid,
    ...extra,
    lines: lines.map((l) => (l.account_code === '101' || l.account_code === '103' ? { ...l, bank_account_id: base.bankAccountId } : l)),
  };
  JournalEntrySchema.parse(entry);
  assertBalanced(entry);
  return entry;
}

export function buildBankCollectionJournal(p: Base & { clientId: string; clientName: string; journalId: string }) {
  const j = buildCollectionJournal({
    collectionId: p.journalId, amount: p.amount, status: p.status, uid: p.uid, clientId: p.clientId, date: p.date,
  });
  if (!j) return null;
  const memo = p.memo ? ` ${p.memo}` : '';
  return finish(p, j.lines, {
    description: `[통장 수금] ${p.clientName}${memo}`, client_id: p.clientId, client_name: p.clientName,
  });
}

export function buildBankCollectionLedger(p: Base & { clientId: string; clientName: string; journalId: string; branchId: string }) {
  const l = buildCollectionLedger({
    collectionId: p.journalId, clientId: p.clientId, clientName: p.clientName, amount: p.amount,
    branchId: p.branchId, uid: p.uid, occurredAt: p.date,
  });
  return l && { id: l.id, data: { ...l.data, ref_type: 'BANK_COLLECTION', bank_tx_id: p.txId, journal_id: p.journalId, allocated_amount: 0 } };
}

export function buildSupplierPaymentJournal(p: Base & { supplierId: string; supplierName: string; accountCode: '251' | '253' }) {
  const apName = p.accountCode === '251' ? '외상매입금' : '미지급금';
  const lines: Line[] = [
    { account_code: p.accountCode, account_name: apName, debit: p.amount, credit: 0, memo: `[통장 지급] ${p.supplierName} ${apName}` },
    { account_code: '103', account_name: '보통예금', debit: 0, credit: p.amount, memo: `[통장 지급] ${p.supplierName} 보통예금` },
  ];
  return finish(p, lines, { description: `[통장 지급] ${p.supplierName}${p.memo ? ` ${p.memo}` : ''}`, client_id: p.supplierId });
}

export function buildExpenseFromBankJournal(p: Base & { counterAccount: string }) {
  const name = findAccount(p.counterAccount)?.name ?? p.counterAccount;
  const lines: Line[] = [
    { account_code: p.counterAccount, account_name: name, debit: p.amount, credit: 0, memo: `[통장 경비] ${name}` },
    { account_code: '103', account_name: '보통예금', debit: 0, credit: p.amount, memo: `[통장 경비] ${name} 보통예금` },
  ];
  return finish(p, lines, { description: `[통장 경비] ${name}${p.memo ? ` ${p.memo}` : ''}` });
}

/** 은행 지급 매입 원장(BPAY_). 지급은 음수 */
export function buildBankPaymentPayable(p: Base & {
  supplierId: string; supplierName: string; accountCode: string; journalId: string; branchId: string;
}) {
  return {
    id: `BPAY_${p.journalId}`,
    data: {
      type: 'PAYMENT' as const, amount: -p.amount, account_code: p.accountCode, ref_type: 'BANK_PAYMENT', ref_id: p.journalId,
      bank_tx_id: p.txId, journal_id: p.journalId, supplier_id: p.supplierId, supplier_name: p.supplierName,
      branch_id: p.branchId, occurred_at: p.date, allocated_amount: 0, created_by: p.uid, created_at: new Date().toISOString(),
    },
  };
}

/** 원장 취소 항목: 원 항목의 부호를 뒤집은 새 문서(COL_x → COLREV_x). 원 문서는 지우지 않는다 */
export function buildLedgerReversal(ledgerId: string, data: Record<string, unknown>, o: { uid: string; date: string; reason: string }) {
  return {
    id: ledgerId.replace('_', 'REV_'),
    data: {
      ...data, amount: -(Number(data.amount) || 0), ref_type: `${String(data.ref_type)}_REVERSAL`, reversed_ledger_id: ledgerId,
      occurred_at: o.date, allocated_amount: 0, reversal_reason: o.reason, created_by: o.uid, created_at: new Date().toISOString(),
    },
  };
}
