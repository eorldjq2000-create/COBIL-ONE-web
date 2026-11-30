import { beforeEach, describe, expect, it, vi } from 'vitest';

const createJournalMock = vi.fn();
const confirmJournalMock = vi.fn();
vi.mock('../w4/write', () => ({ createJournal: (...a: unknown[]) => createJournalMock(...a) }));
vi.mock('../w4/confirm', () => ({ confirmJournal: (...a: unknown[]) => confirmJournalMock(...a) }));
vi.mock('../../inventory/posting', () => ({ postStockMovement: vi.fn() }));

import { createAutoJournal } from '../w4/autoJournal';
import {
  tryCreateExpenseApprovalJournal,
  tryCreatePayrollJournal,
  tryCreatePurchaseReceiptJournal,
  tryCreateSalesReturnJournal,
} from '../autoFlowJournals';

function makeClient(opts: { asDraft?: boolean; accounts?: Array<{ id: string; code: string }> } = {}) {
  const accRows = opts.accounts ?? [
    { id: 'acc-103', code: '103' }, { id: 'acc-108', code: '108' },
    { id: 'acc-135', code: '135' }, { id: 'acc-146', code: '146' },
    { id: 'acc-251', code: '251' }, { id: 'acc-253', code: '253' },
    { id: 'acc-254', code: '254' }, { id: 'acc-255', code: '255' },
    { id: 'acc-401', code: '401' }, { id: 'acc-801', code: '801' },
    { id: 'acc-848', code: '848' },
  ];
  return {
    query: vi.fn(async (sql: string) => {
      if (sql.includes("setting_key = 'autoJournalAsDraft'")) {
        return { rows: opts.asDraft ? [{ value: true }] : [] };
      }
      if (sql.includes('app.current_actor_id()')) return { rows: [{ id: 'member-1' }] };
      if (sql.includes('FROM app.account')) return { rows: accRows };
      return { rows: [] };
    }),
  } as any;
}

describe('autoJournal & 4종 자동 전표 연결', () => {
  beforeEach(() => {
    createJournalMock.mockReset().mockResolvedValue({ id: 'j-1', document_no: 'JRN-1', row_version: '1', status: 'DRAFT' });
    confirmJournalMock.mockReset().mockResolvedValue({ id: 'j-1', document_no: 'JRN-1', row_version: '2', status: 'POSTED' });
  });

  it('기본값은 즉시 확정(POSTED), autoJournalAsDraft=true 설정 시 임시전표(DRAFT)로 남긴다', async () => {
    const rPosted = await createAutoJournal(
      { client: makeClient({ asDraft: false }), companyId: 'c1', memberId: 'm1' } as any,
      { header: { posting_date: '2026-11-30', description: 'test' }, lines: [] } as any,
      { type: 'SHIPMENT', id: 's1', key: 'k1' },
    );
    expect(rPosted.status).toBe('POSTED');
    expect(confirmJournalMock).toHaveBeenCalledTimes(1);

    confirmJournalMock.mockClear();
    const rDraft = await createAutoJournal(
      { client: makeClient({ asDraft: true }), companyId: 'c1', memberId: 'm1' } as any,
      { header: { posting_date: '2026-11-30', description: 'test' }, lines: [] } as any,
      { type: 'SHIPMENT', id: 's1', key: 'k2' },
    );
    expect(rDraft.status).toBe('DRAFT');
    expect(confirmJournalMock).not.toHaveBeenCalled();
  });

  it('입고→매입 전표(146/135 차변, 251 대변) 차대 균형으로 생성', async () => {
    const res = await tryCreatePurchaseReceiptJournal({
      client: makeClient(), companyId: 'c1', receiptId: 'r1', receiptDocNo: 'RCV-1',
      supplierId: 'sup-1', supplyAmount: 100000, taxAmount: 10000, postingDate: '2026-11-30',
    });
    expect(res?.status).toBe('POSTED');
    const lines = createJournalMock.mock.calls[0][1].lines;
    expect(lines.map((l: any) => l.account_id)).toEqual(['acc-146', 'acc-135', 'acc-251']);
    expect(lines.reduce((s: number, l: any) => s + Number(l.base_debit_amount), 0)).toBe(110000);
    expect(lines.reduce((s: number, l: any) => s + Number(l.base_credit_amount), 0)).toBe(110000);
  });

  it('급여 확정(801→254/253) 및 지급(253→103) 전표 생성', async () => {
    await tryCreatePayrollJournal({
      client: makeClient(), companyId: 'c1', memberId: 'm1', runId: 'run-1',
      phase: 'finalize', gross: 3000000, deduction: 300000, net: 2700000, postingDate: '2026-11-30',
    });
    expect(createJournalMock.mock.calls[0][1].lines.map((l: any) => l.account_id)).toEqual(['acc-801', 'acc-254', 'acc-253']);

    await tryCreatePayrollJournal({
      client: makeClient(), companyId: 'c1', memberId: 'm1', runId: 'run-1',
      phase: 'pay', gross: 3000000, deduction: 300000, net: 2700000, postingDate: '2026-11-30',
    });
    expect(createJournalMock.mock.calls[1][1].lines.map((l: any) => l.account_id)).toEqual(['acc-253', 'acc-103']);
  });

  it('지출결재 비용(848→253) 및 반품 매출취소(401/255→108) 전표 생성', async () => {
    await tryCreateExpenseApprovalJournal({
      client: makeClient(), companyId: 'c1', memberId: 'm1', claimId: 'exp-1',
      lines: [{ account_id: null, amount_krw: 50000 }], postingDate: '2026-11-30',
    });
    expect(createJournalMock.mock.calls[0][1].lines.map((l: any) => l.account_id)).toEqual(['acc-848', 'acc-253']);

    await tryCreateSalesReturnJournal({
      client: makeClient(), companyId: 'c1', returnId: 'ret-1', returnDocNo: 'RET-1',
      partyId: 'cust-1', supplyAmount: 20000, taxAmount: 2000, postingDate: '2026-11-30',
    });
    expect(createJournalMock.mock.calls[1][1].lines.map((l: any) => l.account_id)).toEqual(['acc-401', 'acc-255', 'acc-108']);
  });
});
