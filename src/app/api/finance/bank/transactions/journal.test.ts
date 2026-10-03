import { beforeEach, describe, expect, it, vi } from 'vitest';
import { NextRequest } from 'next/server';
import { P, authedAdmin, bankTx, useFake } from './fakeDb.testkit';

const auth = vi.hoisted(() => ({ verifyUser: vi.fn(), write: vi.fn(), view: vi.fn() }));
vi.mock('@/lib/api-auth', () => ({ verifyUser: auth.verifyUser }));
vi.mock('@/utils/permissions', () => ({ checkWritePermission: auth.write }));
vi.mock('@/utils/permissions/serverPermissions', () => ({ checkViewPermission: auth.view }));
vi.mock('@/lib/firebaseAdmin', async () => ({ db: (await import('./fakeDb.testkit')).proxyDb() }));

import { POST as journal } from './[id]/journal/route';

const ctx = { params: Promise.resolve({ id: 'T1' }) };
const post = (body: unknown) => new NextRequest('http://localhost/x', { method: 'POST', body: JSON.stringify(body) });
const T = `${P}BankTransactions/T1`;
const CLIENT = { [`${P}Clients/C9`]: { client_name: '가나다상사' } };

describe('POST journal — 전표 생성 템플릿', () => {
  beforeEach(() => {
    vi.clearAllMocks();
    auth.verifyUser.mockResolvedValue(authedAdmin);
  });

  it('COLLECTION: 거래일·서버 금액으로 전표(103/108)+COL_ 원장+링크, 본문 금액은 무시', async () => {
    const f = useFake({ [T]: bankTx(), ...CLIENT });
    const res = await post({ template: 'COLLECTION', client_id: 'C9', amount: 1, company_code: 'EVIL', memo: '9월분' });
    const out = await journal(res, ctx);
    expect(out.status).toBe(201);
    const jid = (await out.json()).journalId;
    const j = f.store[`${P}JournalEntries/${jid}`] as {
      date: string; total_amount: number; status: string; reconcile_amount_key: string; company_code: string;
      lines: Array<Record<string, unknown>>;
    };
    expect(j).toMatchObject({ date: '2026-10-01', total_amount: 50000, status: 'POSTED', reconcile_amount_key: '50000', company_code: 'C1' });
    expect(j.lines.map((l) => [l.account_code, l.debit, l.credit, l.bank_account_id])).toEqual([['103', 50000, 0, 'A1'], ['108', 0, 50000, undefined]]);
    expect(f.store[`${P}clientReceivables/COL_${jid}`]).toMatchObject({
      amount: -50000, client_id: 'C9', bank_tx_id: 'T1', branch_id: 'B1', occurred_at: '2026-10-01',
    });
    expect(f.store[`${P}BankJournalLinks/${jid}`]).toMatchObject({ bank_tx_id: 'T1' });
    expect(f.store[T]).toMatchObject({
      journal_id: jid, reconcile_status: 'MATCHED', match_kind: 'CREATED', ledger_id: `COL_${jid}`, ledger_col: 'clientReceivables',
    });
  });

  it('DRAFT 모드(ALL)면 전표 DRAFT, 거래는 PENDING_POSTING', async () => {
    const f = useFake({ [T]: bankTx(), ...CLIENT, [`${P}config/accounting`]: { posting_mode: 'ALL' } });
    const out = await journal(post({ template: 'COLLECTION', client_id: 'C9' }), ctx);
    expect(out.status).toBe(201);
    const jid = (await out.json()).journalId;
    expect(f.store[`${P}JournalEntries/${jid}`].status).toBe('DRAFT');
    expect(f.store[T].reconcile_status).toBe('PENDING_POSTING');
  });

  it('SUPPLIER_PAYMENT: 차 251/대 103 + BPAY_ 원장(음수), 순액 키는 음수', async () => {
    const f = useFake({ [T]: bankTx({ type: 'WITHDRAWAL', amount: 30000 }), ...CLIENT });
    const out = await journal(post({ template: 'SUPPLIER_PAYMENT', supplier_id: 'C9' }), ctx);
    const jid = (await out.json()).journalId;
    const j = f.store[`${P}JournalEntries/${jid}`] as { reconcile_amount_key: string; lines: Array<Record<string, unknown>> };
    expect(j.reconcile_amount_key).toBe('-30000');
    expect(j.lines.map((l) => [l.account_code, l.debit, l.credit])).toEqual([['251', 30000, 0], ['103', 0, 30000]]);
    expect(f.store[`${P}supplierPayables/BPAY_${jid}`]).toMatchObject({
      type: 'PAYMENT', amount: -30000, supplier_id: 'C9', account_code: '251', ref_type: 'BANK_PAYMENT',
    });
  });

  it('EXPENSE: 차 8xx/대 103, 원장 없음. 비용 계정이 아니면 400 쓰기 0', async () => {
    const f = useFake({ [T]: bankTx({ type: 'WITHDRAWAL', amount: 30000 }) });
    const bad = await journal(post({ template: 'EXPENSE', counter_account: '251' }), ctx);
    expect([bad.status, (await bad.json()).code]).toEqual([400, 'INVALID_COUNTER_ACCOUNT']);
    expect(f.writes).toHaveLength(0);
    const ok = await journal(post({ template: 'EXPENSE', counter_account: '811' }), ctx);
    expect(ok.status).toBe(201);
    expect(Object.keys(f.store).some((k) => k.includes('supplierPayables') || k.includes('clientReceivables'))).toBe(false);
    expect(f.store[T].ledger_id).toBeNull();
  });

  it('잠긴 달이면 전표 생성 409 — 쓰기 0', async () => {
    const f = useFake({ [T]: bankTx(), ...CLIENT, [`${P}AccountingLocks/2026-10`]: { locked: true } });
    const out = await journal(post({ template: 'COLLECTION', client_id: 'C9' }), ctx);
    expect([out.status, (await out.json()).code]).toEqual([409, 'ACCOUNTING_MONTH_LOCKED']);
    expect(f.writes).toHaveLength(0);
  });

  it('거래일 없으면 400 BANK_DATE_UNKNOWN, 입력 날짜가 엄격하면 통과·틀리면 400', async () => {
    const f = useFake({ [T]: bankTx({ date_ymd: null }), ...CLIENT });
    const none = await journal(post({ template: 'COLLECTION', client_id: 'C9' }), ctx);
    expect([none.status, (await none.json()).code]).toEqual([400, 'BANK_DATE_UNKNOWN']);
    const bad = await journal(post({ template: 'COLLECTION', client_id: 'C9', date: '2026-02-30' }), ctx);
    expect(bad.status).toBe(400);
    expect(f.writes).toHaveLength(0);
    const ok = await journal(post({ template: 'COLLECTION', client_id: 'C9', date: '2026-09-30' }), ctx);
    expect(ok.status).toBe(201);
    expect(f.store[`${P}JournalEntries/${(await ok.json()).journalId}`].date).toBe('2026-09-30');
  });

  it('방향 불일치 400·거래처 없음 400/404·이미 연결 409 — 모두 쓰기 0', async () => {
    const f = useFake({ [T]: bankTx(), [`${P}BankTransactions/T2`]: bankTx({ journal_id: 'J0' }), ...CLIENT });
    const dir = await journal(post({ template: 'SUPPLIER_PAYMENT', supplier_id: 'C9' }), ctx);
    expect([dir.status, (await dir.json()).code]).toEqual([400, 'TEMPLATE_DIRECTION_MISMATCH']);
    const noClient = await journal(post({ template: 'COLLECTION' }), ctx);
    expect([noClient.status, (await noClient.json()).code]).toEqual([400, 'CLIENT_ID_REQUIRED']);
    expect((await journal(post({ template: 'COLLECTION', client_id: 'OTHERCO' }), ctx)).status).toBe(404);
    const dup = await journal(post({ template: 'COLLECTION', client_id: 'C9' }), { params: Promise.resolve({ id: 'T2' }) });
    expect([dup.status, (await dup.json()).code]).toEqual([409, 'ALREADY_MATCHED']);
    expect(f.writes).toHaveLength(0);
  });

  it('다른 회사 거래는 404 — 노출 없음', async () => {
    const f = useFake({ 'Companies/OTHER/BankTransactions/T1': bankTx(), ...CLIENT });
    expect((await journal(post({ template: 'COLLECTION', client_id: 'C9' }), ctx)).status).toBe(404);
    expect(f.writes).toHaveLength(0);
  });
});
