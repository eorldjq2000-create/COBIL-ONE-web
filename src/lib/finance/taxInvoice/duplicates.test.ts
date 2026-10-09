import { describe, it, expect } from 'vitest';
import { findDuplicateCandidates } from './duplicates';

describe('taxInvoice/duplicates (시험 8: 중복 후보 판정)', () => {
  const target = {
    id: 'target-1',
    buyer_corp_num: '123-45-67890',
    write_date: '2026-10-10',
    supply_amount: 500000,
  };

  it('같은 사업자번호·작성일·공급가인 경우 후보로 판정', () => {
    const candidates = [
      {
        id: 'cand-1',
        buyer_corp_num: '1234567890',
        write_date: '2026-10-10',
        supply_amount: 500000,
      },
    ];
    const duplicates = findDuplicateCandidates(target, candidates);
    expect(duplicates).toHaveLength(1);
    expect(duplicates[0].id).toBe('cand-1');
  });

  it('사업자번호, 작성일, 공급가 중 하나라도 다르면 후보 아님', () => {
    const candidates = [
      // 사업자번호 다름
      { id: 'diff-biz', buyer_corp_num: '9999999999', write_date: '2026-10-10', supply_amount: 500000 },
      // 작성일 다름
      { id: 'diff-date', buyer_corp_num: '1234567890', write_date: '2026-10-11', supply_amount: 500000 },
      // 공급가 다름
      { id: 'diff-supply', buyer_corp_num: '1234567890', write_date: '2026-10-10', supply_amount: 499999 },
    ];
    const duplicates = findDuplicateCandidates(target, candidates);
    expect(duplicates).toHaveLength(0);
  });

  it('시험 문서(is_test 또는 provider_env mock/test)는 후보에서 완전 제외', () => {
    const candidates = [
      {
        id: 'test-1',
        buyer_corp_num: '1234567890',
        write_date: '2026-10-10',
        supply_amount: 500000,
        is_test: true,
      },
      {
        id: 'test-2',
        buyer_corp_num: '1234567890',
        write_date: '2026-10-10',
        supply_amount: 500000,
        provider_env: 'mock',
      },
      {
        id: 'test-3',
        buyer_corp_num: '1234567890',
        write_date: '2026-10-10',
        supply_amount: 500000,
        provider_env: 'test',
      },
    ];
    const duplicates = findDuplicateCandidates(target, candidates);
    expect(duplicates).toHaveLength(0);
  });

  it('타겟 자기 자신(동일 id)은 후보에서 제외', () => {
    const candidates = [
      {
        id: 'target-1',
        buyer_corp_num: '1234567890',
        write_date: '2026-10-10',
        supply_amount: 500000,
      },
    ];
    const duplicates = findDuplicateCandidates(target, candidates);
    expect(duplicates).toHaveLength(0);
  });
});
