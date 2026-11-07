import { describe, expect, it } from 'vitest';
import { classifyJournal, journalBankNet, rankCandidates, txSignedAmount } from '@/services/finance/bankReconcile';

// 실제 옛 순수 함수를 실행한다. 금액의 Number 사용은 옛 함수 호출용 시험 입력에만 한정한다.
const cases = [
  { type: 'DEPOSIT', amount: 50000, date: '2026-10-01', expected: 50000, days: 0 },
  { type: 'WITHDRAWAL', amount: 30000, date: '2026-10-04', expected: -30000, days: 3 },
  { type: 'DEPOSIT', amount: 1, date: '2026-09-28', expected: 1, days: 3 },
];

describe('옛 bankReconcile 실행 결과와 bigint 엔진 parity', () => {
  for (const sample of cases) {
    it(`옛 함수 실제 실행: ${sample.type} ${sample.amount} ${sample.date}`, async () => {
      const tx = { id: 'tx', accountId: 'bank', date_ymd: '2026-10-01', ...sample };
      const lines = [{ account_code: '103', bank_account_id: 'bank',
        debit: sample.type === 'DEPOSIT' ? sample.amount : 0,
        credit: sample.type === 'WITHDRAWAL' ? sample.amount : 0 }];
      const journal = { id: 'line', status: 'POSTED', date: sample.date, lines };
      const old = classifyJournal(journal, tx, true);
      expect(txSignedAmount(tx)).toBe(sample.expected);
      expect(journalBankNet(lines)).toBe(sample.expected);
      expect(old).toMatchObject({ id: 'line', kind: 'ACCOUNT', dateDiffDays: sample.days });
      expect(rankCandidates([old!]).suggested).toBe(true);
      console.log('LEGACY_PARITY', JSON.stringify({ ...sample, signed: txSignedAmount(tx), candidate: old }));
      const { classifyCandidate } = await import('../calc');
      expect(classifyCandidate({ id: 'tx', bankAccountId: 'bank', date: tx.date_ymd,
        amount: String(sample.expected), summary: '' }, {
        id: 'line', lineId: 'line', openItemId: null, bankAccountId: 'bank', date: sample.date,
        amount: String(sample.expected), description: '',
      })).toMatchObject({ id: old!.id, kind: old!.kind, dateDiffDays: old!.dateDiffDays });
    });
  }
});
