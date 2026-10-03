import { beforeEach, describe, expect, it, vi } from 'vitest';
import { NextRequest } from 'next/server';
import { P, authedAdmin, bankJournal, bankTx, useFake } from './fakeDb.testkit';
import { toKstDateString } from '@/lib/kst';

const auth = vi.hoisted(() => ({ verifyUser: vi.fn(), write: vi.fn(), view: vi.fn() }));
vi.mock('@/lib/api-auth', () => ({ verifyUser: auth.verifyUser }));
vi.mock('@/utils/permissions', () => ({ checkWritePermission: auth.write }));
vi.mock('@/utils/permissions/serverPermissions', () => ({ checkViewPermission: auth.view }));
vi.mock('@/lib/firebaseAdmin', async () => ({ db: (await import('./fakeDb.testkit')).proxyDb() }));

import { POST as match } from './[id]/match/route';
import { POST as unmatch } from './[id]/unmatch/route';

const ctx = (id: string) => ({ params: Promise.resolve({ id }) });
const post = (body: unknown) => new NextRequest('http://localhost/x', { method: 'POST', body: JSON.stringify(body) });
const lock = (ym: string) => ({ [`${P}AccountingLocks/${ym}`]: { locked: true } });
const T = `${P}BankTransactions/T1`;

describe('POST match', () => {
  beforeEach(() => {
    vi.clearAllMocks();
    auth.verifyUser.mockResolvedValue(authedAdmin);
  });
  const J = { [`${P}JournalEntries/J1`]: bankJournal() };

  it('확정 전표에 연결 — 거래·링크 기록, 사유·실행자 보존', async () => {
    const f = useFake({ [T]: bankTx(), ...J });
    const res = await match(post({ journalId: 'J1', reason: '수동 확인' }), ctx('T1'));
    expect(res.status).toBe(200);
    expect(f.store[T]).toMatchObject({
      journal_id: 'J1', reconcile_status: 'MATCHED', match_kind: 'LINKED', matched_by: 'U1', match_reason: '수동 확인', date_diff_days: 0,
    });
    expect(f.store[`${P}BankJournalLinks/J1`]).toMatchObject({ bank_tx_id: 'T1' });
  });

  it('같은 전표로 재요청은 200 멱등(쓰기 0), 다른 전표는 409 ALREADY_MATCHED', async () => {
    const f = useFake({ [T]: bankTx(), ...J, [`${P}JournalEntries/J2`]: bankJournal() });
    await match(post({ journalId: 'J1' }), ctx('T1'));
    f.writes.length = 0;
    const same = await match(post({ journalId: 'J1' }), ctx('T1'));
    expect(same.status).toBe(200);
    expect((await same.json()).idempotent).toBe(true);
    const other = await match(post({ journalId: 'J2' }), ctx('T1'));
    expect(other.status).toBe(409);
    expect((await other.json()).code).toBe('ALREADY_MATCHED');
    expect(f.writes).toHaveLength(0);
  });

  it('전표 하나를 두 번째 거래에 매칭하면 409 JOURNAL_ALREADY_MATCHED', async () => {
    const f = useFake({ [T]: bankTx(), [`${P}BankTransactions/T2`]: bankTx(), ...J });
    await match(post({ journalId: 'J1' }), ctx('T1'));
    f.writes.length = 0;
    const res = await match(post({ journalId: 'J1' }), ctx('T2'));
    expect(res.status).toBe(409);
    expect((await res.json()).code).toBe('JOURNAL_ALREADY_MATCHED');
    expect(f.writes).toHaveLength(0);
  });

  it('순액 불일치 400·다른 계좌 400·DRAFT 409 — 쓰기 0', async () => {
    const wrongNet = bankJournal({ lines: [
      { account_code: '103', debit: 40000, credit: 0, bank_account_id: 'A1' },
      { account_code: '108', debit: 0, credit: 40000 },
    ] });
    const f = useFake({
      [T]: bankTx(), [`${P}JournalEntries/N1`]: wrongNet, [`${P}JournalEntries/D1`]: bankJournal({ status: 'DRAFT' }),
      [`${P}JournalEntries/A2`]: bankJournal({ lines: [
      { account_code: '103', debit: 50000, credit: 0, bank_account_id: 'A2' },
      { account_code: '108', debit: 0, credit: 50000 },
    ] }),
    });
    const codes = [];
    for (const id of ['N1', 'A2', 'D1']) {
      const res = await match(post({ journalId: id }), ctx('T1'));
      codes.push([res.status, (await res.json()).code]);
    }
    expect(codes).toEqual([[400, 'MATCH_AMOUNT_MISMATCH'], [400, 'MATCH_ACCOUNT_MISMATCH'], [409, 'JOURNAL_NOT_POSTED']]);
    expect(f.writes).toHaveLength(0);
  });

  it('잠긴 달에도 매칭·해제 가능(전표는 불변)', async () => {
    const f = useFake({ [T]: bankTx(), ...J, ...lock('2026-10') });
    expect((await match(post({ journalId: 'J1' }), ctx('T1'))).status).toBe(200);
    expect((await unmatch(post({ reason: '오매칭' }), ctx('T1'))).status).toBe(200);
    expect(f.store[T]).toMatchObject({ journal_id: null, reconcile_status: null, last_unmatch_reason: '오매칭', last_unmatched_by: 'U1' });
    expect(`${P}BankJournalLinks/J1` in f.store).toBe(false);
    expect(f.store[`${P}JournalEntries/J1`]).toEqual(bankJournal());
  });

  it('PENDING_POSTING 거래는 전표 확정 뒤 같은 전표로 match 하면 완료, 확정 전엔 409', async () => {
    const pending = bankTx({ journal_id: 'J1', reconcile_status: 'PENDING_POSTING', match_kind: 'CREATED' });
    const f = useFake({ [T]: pending, [`${P}JournalEntries/J1`]: bankJournal({ status: 'DRAFT' }) });
    expect((await match(post({ journalId: 'J1' }), ctx('T1'))).status).toBe(409);
    expect(f.writes).toHaveLength(0);
    f.store[`${P}JournalEntries/J1`] = bankJournal();
    expect((await match(post({ journalId: 'J1' }), ctx('T1'))).status).toBe(200);
    expect(f.store[T]).toMatchObject({ reconcile_status: 'MATCHED', match_kind: 'CREATED' });
  });

  it('없는 전표 404·잘못된 id 400·쓰기 권한 없으면 403', async () => {
    const f = useFake({ [T]: bankTx() });
    expect((await match(post({ journalId: 'NOPE' }), ctx('T1'))).status).toBe(404);
    expect((await match(post({ journalId: 'a/b' }), ctx('T1'))).status).toBe(400);
    auth.verifyUser.mockResolvedValue({ ...authedAdmin, userData: { company_code: 'C1', role: 'staff' } });
    auth.write.mockResolvedValue(false);
    expect((await match(post({ journalId: 'J1' }), ctx('T1'))).status).toBe(403);
    expect(f.writes).toHaveLength(0);
  });
});

describe('POST unmatch — CREATED 는 보상 작업', () => {
  beforeEach(() => {
    vi.clearAllMocks();
    auth.verifyUser.mockResolvedValue(authedAdmin);
  });
  const created = (extra: Record<string, unknown> = {}) => bankTx({
    journal_id: 'J1', reconcile_status: 'MATCHED', match_kind: 'CREATED', ledger_id: 'COL_J1', ledger_col: 'clientReceivables', ...extra,
  });
  const ledger = { type: 'COLLECTION', amount: -50000, ref_type: 'BANK_COLLECTION', client_id: 'C9', allocated_amount: 0 };
  const seed = (j = bankJournal(), g = ledger) => ({
    [T]: created(), [`${P}JournalEntries/J1`]: j, [`${P}clientReceivables/COL_J1`]: g, [`${P}BankJournalLinks/J1`]: { bank_tx_id: 'T1' },
  });

  it('사유 없으면 400', async () => {
    const f = useFake(seed());
    expect((await unmatch(post({}), ctx('T1'))).status).toBe(400);
    expect(f.writes).toHaveLength(0);
  });

  it('확정 전표: 역분개 1건 + 원장 취소 1건 + 링크 삭제 + 미매칭, 재호출은 쓰기 0', async () => {
    const f = useFake(seed());
    const res = await unmatch(post({ reason: '잘못 만듦' }), ctx('T1'));
    expect(res.status).toBe(200);
    const entries = Object.keys(f.store).filter((k) => k.startsWith(`${P}JournalEntries/`));
    expect(entries).toHaveLength(2);
    expect(f.store[`${P}JournalEntries/J1`].reversed_by).toBeTruthy();
    const rev = f.store[`${P}JournalEntries/${f.store[`${P}JournalEntries/J1`].reversed_by}`];
    expect(rev).toMatchObject({ source: 'REVERSAL', reverse_of: 'J1', date: toKstDateString() });
    expect(f.store[`${P}clientReceivables/COLREV_J1`]).toMatchObject({ amount: 50000, ref_type: 'BANK_COLLECTION_REVERSAL', reversed_ledger_id: 'COL_J1' });
    expect(f.store[`${P}clientReceivables/COL_J1`].amount).toBe(-50000);
    expect(f.store[T]).toMatchObject({ journal_id: null, reconcile_status: null, ledger_id: null });
    expect(`${P}BankJournalLinks/J1` in f.store).toBe(false);
    f.writes.length = 0;
    const again = await unmatch(post({ reason: '재시도' }), ctx('T1'));
    expect((await again.json()).idempotent).toBe(true);
    expect(f.writes).toHaveLength(0);
  });

  it('역분개 날짜가 잠긴 달이면 409 — 어떤 쓰기도 없음(단독 해제 불가)', async () => {
    const f = useFake({ ...seed(), ...lock(toKstDateString().slice(0, 7)) });
    const res = await unmatch(post({ reason: '해제' }), ctx('T1'));
    expect(res.status).toBe(409);
    expect((await res.json()).code).toBe('ACCOUNTING_MONTH_LOCKED');
    expect(f.writes).toHaveLength(0);
    expect(f.store[T].journal_id).toBe('J1');
  });

  it('반제된 원장이면 409 — 쓰기 0', async () => {
    const f = useFake(seed(bankJournal(), { ...ledger, allocated_amount: 100 }));
    const res = await unmatch(post({ reason: '해제' }), ctx('T1'));
    expect(res.status).toBe(409);
    expect((await res.json()).code).toBe('LEDGER_ALLOCATED');
    expect(f.writes).toHaveLength(0);
  });

  it('DRAFT 전표: 역분개 없이 반려 + 원장 취소', async () => {
    const f = useFake(seed(bankJournal({ status: 'DRAFT' })));
    expect((await unmatch(post({ reason: '취소' }), ctx('T1'))).status).toBe(200);
    expect(Object.keys(f.store).filter((k) => k.startsWith(`${P}JournalEntries/`))).toHaveLength(1);
    expect(f.store[`${P}JournalEntries/J1`]).toMatchObject({ status: 'REJECTED' });
    expect(f.store[`${P}clientReceivables/COLREV_J1`]).toBeTruthy();
    expect(f.store[T].journal_id).toBeNull();
  });
});
