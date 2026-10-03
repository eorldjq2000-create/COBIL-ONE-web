import { beforeEach, describe, expect, it, vi } from 'vitest';
import { NextRequest } from 'next/server';
import { P, authedAdmin, bankJournal, bankTx, useFake } from './fakeDb.testkit';

const auth = vi.hoisted(() => ({ verifyUser: vi.fn(), write: vi.fn(), view: vi.fn() }));
vi.mock('@/lib/api-auth', () => ({ verifyUser: auth.verifyUser }));
vi.mock('@/utils/permissions', () => ({ checkWritePermission: auth.write }));
vi.mock('@/utils/permissions/serverPermissions', () => ({ checkViewPermission: auth.view }));
vi.mock('@/lib/firebaseAdmin', async () => ({ db: (await import('./fakeDb.testkit')).proxyDb() }));

import { GET as list } from './route';
import { GET as candidates } from './[id]/candidates/route';

const ctx = (id: string) => ({ params: Promise.resolve({ id }) });
const get = (url: string) => new NextRequest(`http://localhost${url}`);
const links = (id: string, tx = 'OTHER') => ({ [`${P}BankJournalLinks/${id}`]: { bank_tx_id: tx } });
const legacyLines = [
  { account_code: '103', debit: 50000, credit: 0 }, { account_code: '108', debit: 0, credit: 50000 },
];

describe('GET /api/finance/bank/transactions', () => {
  beforeEach(() => {
    vi.clearAllMocks();
    auth.verifyUser.mockResolvedValue(authedAdmin);
    auth.view.mockResolvedValue(true);
  });

  it('조회 권한이 없으면 403', async () => {
    useFake({});
    auth.view.mockResolvedValue(false);
    expect((await list(get('/api/finance/bank/transactions?account_id=A1'))).status).toBe(403);
  });

  it('계좌·상태 필터와 문서 id 커서(100건)', async () => {
    const seed: Record<string, Record<string, unknown>> = {};
    for (let i = 0; i < 101; i++) seed[`${P}BankTransactions/T${String(i).padStart(3, '0')}`] = bankTx({ reconcile_status: i === 0 ? 'MATCHED' : null });
    seed[`${P}BankTransactions/X1`] = bankTx({ accountId: 'A2' });
    useFake(seed);
    const all = await (await list(get('/api/finance/bank/transactions?account_id=A1'))).json();
    expect(all.transactions).toHaveLength(100);
    expect(all.nextCursor).toBe('T099');
    const page2 = await (await list(get('/api/finance/bank/transactions?account_id=A1&cursor=T099&status=UNMATCHED'))).json();
    expect(page2.transactions.map((r: { id: string }) => r.id)).toEqual(['T100']);
    const matched = await (await list(get('/api/finance/bank/transactions?account_id=A1&status=MATCHED'))).json();
    expect(matched.transactions.map((r: { id: string }) => r.id)).toEqual(['T000']);
  });

  it('account_id 없으면 400', async () => {
    useFake({});
    expect((await list(get('/api/finance/bank/transactions'))).status).toBe(400);
  });
});

describe('GET /api/finance/bank/transactions/{id}/candidates', () => {
  beforeEach(() => {
    vi.clearAllMocks();
    auth.verifyUser.mockResolvedValue(authedAdmin);
    auth.view.mockResolvedValue(true);
  });
  const run = async (seed: Record<string, Record<string, unknown>>, q = '') => {
    useFake({ [`${P}BankTransactions/T1`]: bankTx(), ...seed });
    return (await candidates(get(`/api/finance/bank/transactions/T1/candidates${q}`), ctx('T1'))).json();
  };

  it('같은 계좌 확정 전표 1개면 suggested', async () => {
    const r = await run({ [`${P}JournalEntries/J1`]: bankJournal() });
    expect(r.suggested).toBe(true);
    expect(r.candidates.map((c: { id: string }) => c.id)).toEqual(['J1']);
  });

  it('다른 계좌 전표·DRAFT 전표는 후보에서 제외', async () => {
    const other = bankJournal({ lines: [
      { account_code: '103', debit: 50000, credit: 0, bank_account_id: 'A2' },
      { account_code: '108', debit: 0, credit: 50000 },
    ] });
    const r = await run({ [`${P}JournalEntries/J1`]: other, [`${P}JournalEntries/J2`]: bankJournal({ status: 'DRAFT' }) });
    expect(r.candidates).toHaveLength(0);
    expect(r.manualCandidates).toHaveLength(0);
  });

  it('같은 금액 전표 2개는 ambiguous, 자동 선택 없음', async () => {
    const r = await run({ [`${P}JournalEntries/J1`]: bankJournal(), [`${P}JournalEntries/J2`]: bankJournal({ date: '2026-10-03' }) });
    expect(r.ambiguous).toBe(true);
    expect(r.suggested).toBe(false);
    expect(r.candidates.map((c: { id: string }) => c.id)).toEqual(['J1', 'J2']);
  });

  it('계좌 없는 레거시 전표는 수동 확인 후보로만 분리', async () => {
    const r = await run({ [`${P}JournalEntries/L1`]: bankJournal({ reconcile_amount_key: undefined, lines: legacyLines }) });
    expect(r.candidates).toHaveLength(0);
    expect(r.suggested).toBe(false);
    expect(r.manualCandidates.map((c: { id: string }) => c.id)).toEqual(['L1']);
  });

  it('이미 링크된 전표·역분개된 전표·날짜 창 밖 전표는 제외, wide 면 창 밖 허용', async () => {
    const seed = {
      [`${P}JournalEntries/J1`]: bankJournal(), ...links('J1'),
      [`${P}JournalEntries/J2`]: bankJournal({ reversed_by: 'R1' }),
      [`${P}JournalEntries/J3`]: bankJournal({ date: '2026-10-09' }),
    };
    expect((await run(seed)).candidates).toHaveLength(0);
    expect((await run(seed, '?wide=1')).candidates.map((c: { id: string }) => c.id)).toEqual(['J3']);
  });

  it('조회 상한 도달 시 truncated:true', async () => {
    const seed: Record<string, Record<string, unknown>> = {};
    for (let i = 0; i < 500; i++) seed[`${P}JournalEntries/K${i}`] = bankJournal({ status: 'REJECTED' });
    expect((await run(seed)).truncated).toBe(true);
  });

  it('날짜 미인식 거래는 dateUnknown 표시', async () => {
    useFake({ [`${P}BankTransactions/T1`]: bankTx({ date_ymd: null }), [`${P}JournalEntries/J1`]: bankJournal() });
    const r = await (await candidates(get('/api/finance/bank/transactions/T1/candidates'), ctx('T1'))).json();
    expect(r.dateUnknown).toBe(true);
    expect(r.candidates).toHaveLength(1);
  });

  it('없는 거래 404', async () => {
    useFake({});
    expect((await candidates(get('/api/finance/bank/transactions/NOPE/candidates'), ctx('NOPE'))).status).toBe(404);
  });
});
