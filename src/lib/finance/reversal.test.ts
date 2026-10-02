import { describe, expect, it } from 'vitest';
import { buildReversalEntry, type ReversalOriginalEntry } from './reversal';

describe('buildReversalEntry pure function', () => {
  const sampleOriginal: ReversalOriginalEntry = {
    id: 'journal_123',
    type: 'expense',
    date: '2026-09-15',
    total_amount: 50000,
    description: '사무용품 구입',
    status: 'POSTED',
    branch: 'HQ',
    client_id: 'c_01',
    client_name: '테스트거래처',
    project_id: 'p_01',
    project_name: '테스트프로젝트',
    lines: [
      {
        account_code: '8300',
        account_name: '소모품비',
        debit: 50000,
        credit: 0,
        memo: '문구류',
      },
      {
        account_code: '1010',
        account_name: '보통예금',
        debit: 0,
        credit: 50000,
        memo: '계좌이체',
      },
    ],
  };

  it('차변과 대변이 서로 바뀌고 합계와 균형이 유지된 역분개 전표를 생성한다', () => {
    const result = buildReversalEntry(sampleOriginal, {
      uid: 'user_456',
      date: '2026-10-03',
      reason: '오입력 취소',
    });

    expect(result.status).toBe('POSTED');
    expect(result.source).toBe('REVERSAL');
    expect(result.reverse_of).toBe('journal_123');
    expect(result.reversal_reason).toBe('오입력 취소');
    expect(result.description).toBe('[역분개] 사무용품 구입');
    expect(result.date).toBe('2026-10-03');
    expect(result.total_amount).toBe(50000);
    expect(result.created_by).toBe('user_456');
    expect(result.branch).toBe('HQ');
    expect(result.client_id).toBe('c_01');
    expect(result.project_id).toBe('p_01');

    expect(result.lines).toHaveLength(2);
    const line0 = result.lines![0];
    const line1 = result.lines![1];

    expect(line0.account_code).toBe('8300');
    expect(line0.debit).toBe(0);
    expect(line0.credit).toBe(50000);
    expect(line0.memo).toBe('문구류');

    expect(line1.account_code).toBe('1010');
    expect(line1.debit).toBe(50000);
    expect(line1.credit).toBe(0);
    expect(line1.memo).toBe('계좌이체');

    const sumDebit = result.lines!.reduce((acc, l) => acc + l.debit, 0);
    const sumCredit = result.lines!.reduce((acc, l) => acc + l.credit, 0);
    expect(sumDebit).toBe(sumCredit);
    expect(sumDebit).toBe(result.total_amount);
  });

  it('lines 분개 라인이 없는 전표는 에러를 던진다', () => {
    const invalidEntry: ReversalOriginalEntry = {
      ...sampleOriginal,
      lines: [],
    };

    expect(() =>
      buildReversalEntry(invalidEntry, {
        uid: 'user_456',
        date: '2026-10-03',
        reason: '라인 누락',
      })
    ).toThrow('전표 분개 줄(lines)이 비어 있습니다.');
  });

  it('원전표가 이미 역분개 전표(source: REVERSAL)인 경우 에러를 던진다', () => {
    const reversalEntry: ReversalOriginalEntry = {
      ...sampleOriginal,
      source: 'REVERSAL',
    };

    expect(() =>
      buildReversalEntry(reversalEntry, {
        uid: 'user_456',
        date: '2026-10-03',
        reason: '역분개의 역분개 시도',
      })
    ).toThrow('역분개 전표는 역분개할 수 없습니다.');
  });
});
