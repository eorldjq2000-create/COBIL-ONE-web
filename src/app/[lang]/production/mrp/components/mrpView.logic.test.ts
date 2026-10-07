import { describe, it, expect } from 'vitest';
import {
  buildWarnings,
  vendorLabel,
  poResultSummary,
} from './mrpView.logic';

describe('buildWarnings', () => {
  it('flags가 없으면(null/undefined) 빈 배열을 반환한다', () => {
    expect(buildWarnings(null)).toEqual([]);
    expect(buildWarnings(undefined)).toEqual([]);
  });

  it('각 kind의 개수와 품목을 정확히 매핑한다', () => {
    const warnings = buildWarnings(
      {
        cycleProductCodes: ['ITEM-C1'],
        unmatchedItems: ['ITEM-U1', 'ITEM-U2'],
        openPoTruncated: true,
        unresolvedVendorItems: ['ITEM-V1'],
        leadTimeAssumedItems: ['ITEM-L1', 'ITEM-L2', 'ITEM-L3'],
      },
      ['ITEM-C2']
    );

    expect(warnings).toEqual([
      { kind: 'CYCLE', count: 2, items: ['ITEM-C2', 'ITEM-C1'] },
      { kind: 'UNMATCHED', count: 2, items: ['ITEM-U1', 'ITEM-U2'] },
      { kind: 'PO_TRUNCATED', count: 1, items: [] },
      { kind: 'VENDOR', count: 1, items: ['ITEM-V1'] },
      { kind: 'LEADTIME', count: 3, items: ['ITEM-L1', 'ITEM-L2', 'ITEM-L3'] },
    ]);
  });

  it('비어 있는 항목은 경고 배열에서 제외한다', () => {
    const warnings = buildWarnings({
      cycleProductCodes: [],
      unmatchedItems: [],
      openPoTruncated: false,
      unresolvedVendorItems: [],
      leadTimeAssumedItems: [],
    });
    expect(warnings).toEqual([]);
  });

  it('cycleItems와 cycleProductCodes의 합집합 중복을 제거한다', () => {
    const warnings = buildWarnings(
      { cycleProductCodes: ['ITEM-A', 'ITEM-B'] },
      ['ITEM-B', 'ITEM-C']
    );

    expect(warnings).toHaveLength(1);
    expect(warnings[0].kind).toBe('CYCLE');
    expect(warnings[0].count).toBe(3);
    expect(warnings[0].items).toEqual(['ITEM-B', 'ITEM-C', 'ITEM-A']);
  });
});

describe('vendorLabel', () => {
  it('vendorStatus가 거래처 미지정이면 unassigned: true, text: 빈 문자열을 반환한다', () => {
    const result = vendorLabel({
      preferredVendorId: 'vend-123',
      preferredVendorName: '테스트상사',
      vendorStatus: '거래처 미지정',
    });
    expect(result).toEqual({ text: '', unassigned: true });
  });

  it('preferredVendorId가 없으면 unassigned: true, text: 빈 문자열을 반환한다', () => {
    const result1 = vendorLabel({
      preferredVendorId: '',
      preferredVendorName: '임시이름',
      vendorStatus: '확인됨',
    });
    expect(result1).toEqual({ text: '', unassigned: true });

    const result2 = vendorLabel(null);
    expect(result2).toEqual({ text: '', unassigned: true });
  });

  it('거래처가 정상 지정된 경우 이름과 unassigned: false를 반환한다', () => {
    const result = vendorLabel({
      preferredVendorId: 'vend-456',
      preferredVendorName: '대한물산',
      vendorStatus: '확인됨',
    });
    expect(result).toEqual({ text: '대한물산', unassigned: false });
  });
});

describe('poResultSummary', () => {
  it('excluded가 없을 때 excluded 0과 빈 목록을 반환한다', () => {
    const summary = poResultSummary({
      createdPoCount: 3,
    });
    expect(summary).toEqual({
      created: 3,
      excluded: 0,
      excludedItems: [],
    });
  });

  it('excluded가 있을 때 건수와 품목 목록을 정확히 반환한다', () => {
    const summary = poResultSummary({
      createdPoCount: 2,
      excludedCount: 2,
      excludedItems: ['자재A', '자재B'],
    });
    expect(summary).toEqual({
      created: 2,
      excluded: 2,
      excludedItems: ['자재A', '자재B'],
    });
  });

  it('data가 null이나 undefined일 때 기본값을 반환한다', () => {
    expect(poResultSummary(null)).toEqual({
      created: 0,
      excluded: 0,
      excludedItems: [],
    });
  });
});
