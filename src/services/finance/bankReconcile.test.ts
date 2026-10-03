import { describe, expect, it } from 'vitest';
import {
  classifyJournal, diffDays, journalBankNet, rankCandidates, shiftYmd, txDateYmd, txSignedAmount, type Candidate,
} from './bankReconcile';

const tx = { id: 'T1', accountId: 'A1', date_ymd: '2026-10-01', amount: 50000, type: 'DEPOSIT' };
const lines = (acct?: string, amount = 50000) => [
  { account_code: '103', debit: amount, credit: 0, ...(acct ? { bank_account_id: acct } : {}) },
  { account_code: '108', debit: 0, credit: amount },
];
const j = (o: Record<string, unknown> = {}) => ({ id: 'J1', status: 'POSTED', date: '2026-10-01', lines: lines('A1'), ...o });

describe('bankReconcile 순수 계산', () => {
  it('입금은 +, 출금은 −, 이상한 금액·type 은 null', () => {
    expect(txSignedAmount(tx)).toBe(50000);
    expect(txSignedAmount({ ...tx, type: 'WITHDRAWAL' })).toBe(-50000);
    expect(txSignedAmount({ ...tx, amount: 0 })).toBeNull();
    expect(txSignedAmount({ ...tx, amount: 1.5 })).toBeNull();
    expect(txSignedAmount({ ...tx, type: 'X' })).toBeNull();
  });

  it('거래일은 엄격한 달력일만 인정', () => {
    expect(txDateYmd(tx)).toBe('2026-10-01');
    expect(txDateYmd({ ...tx, date_ymd: '2026-02-30' })).toBeNull();
    expect(txDateYmd({ ...tx, date_ymd: undefined })).toBeNull();
    expect(shiftYmd('2026-10-01', -3)).toBe('2026-09-28');
    expect(diffDays('2026-10-04', '2026-10-01')).toBe(3);
  });

  it('103 순액만 센다(차−대)', () => {
    expect(journalBankNet(lines('A1'))).toBe(50000);
    expect(journalBankNet([{ account_code: '103', debit: 0, credit: 7 }])).toBe(-7);
    expect(journalBankNet([{ account_code: '108', debit: 9, credit: 0 }])).toBe(0);
  });

  it('후보 판정: 확정·순액·계좌·날짜 창', () => {
    expect(classifyJournal(j(), tx, true)).toMatchObject({ id: 'J1', kind: 'ACCOUNT', dateDiffDays: 0 });
    expect(classifyJournal(j({ status: 'DRAFT' }), tx, true)).toBeNull();
    expect(classifyJournal(j({ status: 'APPROVED' }), tx, true)).not.toBeNull();
    expect(classifyJournal(j({ reversed_by: 'R' }), tx, true)).toBeNull();
    expect(classifyJournal(j({ source: 'REVERSAL' }), tx, true)).toBeNull();
    expect(classifyJournal(j({ lines: lines('A1', 40000) }), tx, true)).toBeNull();
    expect(classifyJournal(j({ lines: lines('A2') }), tx, true)).toBeNull();
    expect(classifyJournal(j({ lines: lines() }), tx, true)).toMatchObject({ kind: 'LEGACY' });
    expect(classifyJournal(j({ date: '2026-10-05' }), tx, true)).toBeNull();
    expect(classifyJournal(j({ date: '2026-10-05' }), tx, false)).toMatchObject({ dateDiffDays: 4 });
  });

  it('정렬: 날짜 차 → 생성순 → id, 레거시는 자동 제안에서 분리', () => {
    const c = (id: string, d: number | null, kind: Candidate['kind'] = 'ACCOUNT', at = ''): Candidate => ({
      id, date: '', description: '', total_amount: 0, status: 'POSTED', kind, dateDiffDays: d, created_at: at,
    });
    const r = rankCandidates([c('b', 1), c('a', 1), c('z', 0), c('L', 0, 'LEGACY'), c('n', null)]);
    expect(r.candidates.map((x) => x.id)).toEqual(['z', 'a', 'b', 'n']);
    expect(r.manualCandidates.map((x) => x.id)).toEqual(['L']);
    expect(r.ambiguous).toBe(true);
    expect(r.suggested).toBe(false);
    expect(rankCandidates([c('a', 0), c('a', 0)]).suggested).toBe(true);
    expect(rankCandidates([c('L', 0, 'LEGACY')]).suggested).toBe(false);
  });
});
