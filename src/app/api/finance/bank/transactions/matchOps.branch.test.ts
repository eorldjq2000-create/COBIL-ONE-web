import { beforeEach, describe, expect, it, vi } from 'vitest';
import { P, bankTx, useFake } from './fakeDb.testkit';

const auth = vi.hoisted(() => ({ verifyUser: vi.fn(), write: vi.fn(), view: vi.fn() }));
vi.mock('@/lib/api-auth', () => ({ verifyUser: auth.verifyUser }));
vi.mock('@/utils/permissions', () => ({ checkWritePermission: auth.write }));
vi.mock('@/utils/permissions/serverPermissions', () => ({ checkViewPermission: auth.view }));
vi.mock('@/lib/firebaseAdmin', async () => ({ db: (await import('./fakeDb.testkit')).proxyDb() }));

import { unmatchBankTransaction } from './matchOps';

const T = `${P}BankTransactions/T1`;
const J = `${P}JournalEntries/J1`;
const L = `${P}clientReceivables/COL_J1`;

describe('matchOps branch isolation', () => {
  beforeEach(() => {
    vi.clearAllMocks();
  });

  it('(d) 원천 전표 branch_uid B1 -> 역분개 전표에 B1 전파', async () => {
    const f = useFake({
      [T]: bankTx({
        journal_id: 'J1',
        match_kind: 'CREATED',
        ledger_id: 'COL_J1',
        ledger_col: 'clientReceivables',
      }),
      [J]: {
        id: 'J1',
        status: 'POSTED',
        date: '2026-10-01',
        total_amount: 50000,
        branch_uid: 'B1',
        lines: [
          { account_code: '103', debit: 50000, credit: 0 },
          { account_code: '108', debit: 0, credit: 50000 },
        ],
      },
      [L]: {
        id: 'COL_J1',
        amount: -50000,
        allocated_amount: 0,
        branch_uid: 'B1',
      },
      [`${P}BankJournalLinks/J1`]: { bank_tx_id: 'T1' },
    });

    const res = await unmatchBankTransaction({
      cc: 'C1',
      txId: 'T1',
      uid: 'U1',
      reason: '오류 취소',
      uname: '관리자',
    });
    expect(res.reversed).toBe(true);

    const revJournalKey = Object.keys(f.store).find(
      (k) => k.startsWith(`${P}JournalEntries/`) && k !== J
    );
    expect(revJournalKey).toBeDefined();
    const revJournal = f.store[revJournalKey!] as any;
    expect(revJournal.branch_uid).toBe('B1');

    const revLedgerKey = Object.keys(f.store).find(
      (k) => k.startsWith(`${P}clientReceivables/`) && k !== L
    );
    expect(revLedgerKey).toBeDefined();
    const revLedger = f.store[revLedgerKey!] as any;
    expect(revLedger.branch_uid).toBe('B1');
  });

  it('(b) 원천 전표 branch_uid 없음 -> 역분개 전표에 HQ 기록', async () => {
    const f = useFake({
      [T]: bankTx({
        journal_id: 'J1',
        match_kind: 'CREATED',
      }),
      [J]: {
        id: 'J1',
        status: 'POSTED',
        date: '2026-10-01',
        total_amount: 50000,
        lines: [
          { account_code: '103', debit: 50000, credit: 0 },
          { account_code: '108', debit: 0, credit: 50000 },
        ],
      },
      [`${P}BankJournalLinks/J1`]: { bank_tx_id: 'T1' },
    });

    const res = await unmatchBankTransaction({
      cc: 'C1',
      txId: 'T1',
      uid: 'U1',
      reason: '오류 취소',
      uname: '관리자',
    });
    expect(res.reversed).toBe(true);

    const revJournalKey = Object.keys(f.store).find(
      (k) => k.startsWith(`${P}JournalEntries/`) && k !== J
    );
    expect(revJournalKey).toBeDefined();
    const revJournal = f.store[revJournalKey!] as any;
    expect(revJournal.branch_uid).toBe('HQ');
  });

  it('(f) 기존 거절 (거래 문서 없음) -> 쓰기 0회', async () => {
    const f = useFake({});
    const beforeCount = Object.keys(f.store).length;

    await expect(
      unmatchBankTransaction({
        cc: 'C1',
        txId: 'NON_EXISTENT',
        uid: 'U1',
        reason: '취소',
        uname: '관리자',
      })
    ).rejects.toThrow('거래를 찾을 수 없습니다.');

    expect(Object.keys(f.store).length).toBe(beforeCount);
  });
});
