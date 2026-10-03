import { describe, expect, it } from 'vitest';
import {
  buildBankCollectionJournal, buildBankCollectionLedger, buildBankPaymentPayable, buildExpenseFromBankJournal,
  buildLedgerReversal, buildSupplierPaymentJournal, isExpenseAccount,
} from './bankJournalTemplates';

const base = { txId: 'T1', amount: 50000, date: '2026-10-01', status: 'POSTED' as const, uid: 'U1', bankAccountId: 'A1' };
const sum = (ls: Array<{ debit: number; credit: number }>) => [ls.reduce((s, l) => s + l.debit, 0), ls.reduce((s, l) => s + l.credit, 0)];

describe('bankJournalTemplates', () => {
  it('수금: 103 줄에만 계좌, 날짜는 거래일, 키는 순액', () => {
    const j = buildBankCollectionJournal({ ...base, clientId: 'C9', clientName: '가나다', journalId: 'J1' })!;
    expect(j.date).toBe('2026-10-01');
    expect(j.reconcile_amount_key).toBe('50000');
    expect(j.lines.map((l) => [l.account_code, (l as { bank_account_id?: string }).bank_account_id])).toEqual([['103', 'A1'], ['108', undefined]]);
    expect(sum(j.lines)).toEqual([50000, 50000]);
    expect(j).toMatchObject({ source: 'BANK', source_doc_id: 'T1', bank_tx_id: 'T1', client_id: 'C9' });
  });

  it('수금 원장은 전표 id 기반 COL_ 이고 음수', () => {
    const l = buildBankCollectionLedger({ ...base, clientId: 'C9', clientName: '가나다', journalId: 'J1', branchId: 'B1' })!;
    expect(l.id).toBe('COL_J1');
    expect(l.data).toMatchObject({ amount: -50000, ref_type: 'BANK_COLLECTION', bank_tx_id: 'T1', occurred_at: '2026-10-01', allocated_amount: 0 });
  });

  it('지급: 251/253 차변, 103 대변, 키는 음수', () => {
    const j = buildSupplierPaymentJournal({ ...base, supplierId: 'S1', supplierName: '공급사', accountCode: '253' });
    expect(j.lines.map((l) => [l.account_code, l.debit, l.credit])).toEqual([['253', 50000, 0], ['103', 0, 50000]]);
    expect(j.reconcile_amount_key).toBe('-50000');
    const p = buildBankPaymentPayable({ ...base, supplierId: 'S1', supplierName: '공급사', accountCode: '253', journalId: 'J1', branchId: '' });
    expect(p).toMatchObject({ id: 'BPAY_J1', data: { amount: -50000, account_code: '253', bank_tx_id: 'T1' } });
  });

  it('경비: 비용 계정만 허용', () => {
    expect(isExpenseAccount('811')).toBe(true);
    expect(isExpenseAccount('251')).toBe(false);
    expect(isExpenseAccount('899')).toBe(false);
    const j = buildExpenseFromBankJournal({ ...base, counterAccount: '811' });
    expect(j.lines[0]).toMatchObject({ account_code: '811', debit: 50000 });
    expect(j.lines[1]).toMatchObject({ account_code: '103', credit: 50000, bank_account_id: 'A1' });
  });

  it('원장 취소 항목은 부호만 뒤집은 새 문서', () => {
    const r = buildLedgerReversal(
      'BPAY_J1', { amount: -50000, ref_type: 'BANK_PAYMENT', allocated_amount: 0 }, { uid: 'U1', date: '2026-10-02', reason: '취소' },
    );
    expect(r.id).toBe('BPAYREV_J1');
    expect(r.data).toMatchObject({ amount: 50000, ref_type: 'BANK_PAYMENT_REVERSAL', reversed_ledger_id: 'BPAY_J1', occurred_at: '2026-10-02' });
  });
});
