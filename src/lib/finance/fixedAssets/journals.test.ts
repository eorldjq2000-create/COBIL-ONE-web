import { describe, expect, it } from 'vitest';
import {
  buildDepreciationLines,
  buildDisposalLines,
  FixedAssetJournalError,
} from './journals';

describe('src/lib/finance/fixedAssets/journals', () => {
  it('buildDepreciationLines generates balanced 818 Dr / 213 Cr lines', () => {
    const lines = buildDepreciationLines(250000);
    expect(lines).toHaveLength(2);
    expect(lines[0]).toEqual({
      account_code: '818',
      account_name: '감가상각비',
      debit: 250000,
      credit: 0,
      memo: '월 감가상각비 계상',
    });
    expect(lines[1]).toEqual({
      account_code: '213',
      account_name: '감가상각누계액',
      debit: 0,
      credit: 250000,
      memo: '월 감가상각누계액 적립',
    });
  });

  it('buildDepreciationLines throws FixedAssetJournalError on invalid amounts', () => {
    const invalidAmounts = [0, -500, 100.5, NaN, '500' as any, null as any];
    for (const amt of invalidAmounts) {
      expect(() => buildDepreciationLines(amt)).toThrow(FixedAssetJournalError);
    }
  });

  it('buildDisposalLines handles gain scenario (proceeds > book value)', () => {
    // 원가 1,000,000 / 누계액 400,000 (장부가 600,000) / 대금 800,000 -> 이익 200,000
    const lines = buildDisposalLines({
      cost: 1000000,
      accumulated: 400000,
      proceeds: 800000,
    });
    expect(lines).toHaveLength(4);

    const codes = lines.map((l) => l.account_code);
    expect(codes).toContain('213'); // 감가상각누계액 (차)
    expect(codes).toContain('103'); // 보통예금 (차)
    expect(codes).toContain('212'); // 비품 (대)
    expect(codes).toContain('914'); // 유형자산처분이익 (대)
    expect(codes).not.toContain('954'); // 손실 계정 없음

    const sumDebit = lines.reduce((s, l) => s + l.debit, 0);
    const sumCredit = lines.reduce((s, l) => s + l.credit, 0);
    expect(sumDebit).toBe(1200000);
    expect(sumCredit).toBe(1200000);
  });

  it('buildDisposalLines handles loss scenario (proceeds < book value)', () => {
    // 원가 1,000,000 / 누계액 400,000 (장부가 600,000) / 대금 300,000 -> 손실 300,000
    const lines = buildDisposalLines({
      cost: 1000000,
      accumulated: 400000,
      proceeds: 300000,
    });
    expect(lines).toHaveLength(4);

    const codes = lines.map((l) => l.account_code);
    expect(codes).toContain('213'); // 감가상각누계액 (차)
    expect(codes).toContain('103'); // 보통예금 (차)
    expect(codes).toContain('954'); // 유형자산처분손실 (차)
    expect(codes).toContain('212'); // 비품 (대)
    expect(codes).not.toContain('914'); // 이익 계정 없음

    const sumDebit = lines.reduce((s, l) => s + l.debit, 0);
    const sumCredit = lines.reduce((s, l) => s + l.credit, 0);
    expect(sumDebit).toBe(1000000);
    expect(sumCredit).toBe(1000000);
  });

  it('buildDisposalLines handles break-even scenario (omits gain/loss lines)', () => {
    // 원가 1,000,000 / 누계액 400,000 / 대금 600,000 -> 손익 0 (줄 생략)
    const lines = buildDisposalLines({
      cost: 1000000,
      accumulated: 400000,
      proceeds: 600000,
    });
    expect(lines).toHaveLength(3);

    const codes = lines.map((l) => l.account_code);
    expect(codes).toEqual(['213', '103', '212']);
    expect(codes).not.toContain('914');
    expect(codes).not.toContain('954');

    const sumDebit = lines.reduce((s, l) => s + l.debit, 0);
    const sumCredit = lines.reduce((s, l) => s + l.credit, 0);
    expect(sumDebit).toBe(1000000);
    expect(sumCredit).toBe(1000000);
  });

  it('buildDisposalLines handles 0 proceeds (omits 103 cash line)', () => {
    // 원가 1,000,000 / 누계액 400,000 / 대금 0 -> 103 없음, 손실 600,000
    const lines = buildDisposalLines({
      cost: 1000000,
      accumulated: 400000,
      proceeds: 0,
    });
    expect(lines).toHaveLength(3);

    const codes = lines.map((l) => l.account_code);
    expect(codes).toContain('213');
    expect(codes).toContain('954');
    expect(codes).toContain('212');
    expect(codes).not.toContain('103');

    const sumDebit = lines.reduce((s, l) => s + l.debit, 0);
    const sumCredit = lines.reduce((s, l) => s + l.credit, 0);
    expect(sumDebit).toBe(1000000);
    expect(sumCredit).toBe(1000000);
  });

  it('buildDisposalLines handles proceeds > cost scenario', () => {
    // 원가 1,000,000 / 누계액 200,000 (장부가 800,000) / 대금 1,500,000 -> 이익 700,000
    const lines = buildDisposalLines({
      cost: 1000000,
      accumulated: 200000,
      proceeds: 1500000,
    });
    expect(lines).toHaveLength(4);

    const sumDebit = lines.reduce((s, l) => s + l.debit, 0);
    const sumCredit = lines.reduce((s, l) => s + l.credit, 0);
    expect(sumDebit).toBe(1700000);
    expect(sumCredit).toBe(1700000);
  });

  it('buildDisposalLines rejects invalid inputs', () => {
    // cost <= 0
    expect(() =>
      buildDisposalLines({ cost: 0, accumulated: 0, proceeds: 0 })
    ).toThrow(FixedAssetJournalError);

    // accumulated > cost
    expect(() =>
      buildDisposalLines({ cost: 500, accumulated: 600, proceeds: 100 })
    ).toThrow(FixedAssetJournalError);

    // negative values
    expect(() =>
      buildDisposalLines({ cost: 500, accumulated: -1, proceeds: 100 })
    ).toThrow(FixedAssetJournalError);
    expect(() =>
      buildDisposalLines({ cost: 500, accumulated: 0, proceeds: -10 })
    ).toThrow(FixedAssetJournalError);
  });
});
