import { describe, it, expect } from 'vitest';
import { sortWarehouseLists, getBranchPriority } from './warehouseSort';

describe('warehouseSort (창고 목록 정렬 규칙)', () => {
  it('공통 -> 본사 -> 지점 순으로 우선순위가 정확히 매겨진다', () => {
    expect(getBranchPriority('공통')).toBe(1);
    expect(getBranchPriority('공용')).toBe(1);
    expect(getBranchPriority('COMMON')).toBe(1);
    expect(getBranchPriority(null)).toBe(1);
    expect(getBranchPriority('본사')).toBe(2);
    expect(getBranchPriority('HQ')).toBe(2);
    expect(getBranchPriority('부산지점')).toBe(3);
    expect(getBranchPriority('서울강남')).toBe(3);
  });

  it('지점 우선순위 및 동일 지점 내 ㄱㄴㄷ + 자연어 숫자순으로 정렬된다', () => {
    const rawLists = [
      { branch_id: '부산지점', list_name: '부산 10창고' },
      { branch_id: '본사', list_name: '본사 자재창고' },
      { branch_id: '공통', list_name: '전사 공용물류' },
      { branch_id: '부산지점', list_name: '부산 2창고' },
      { branch_id: '부산지점', list_name: '부산 1창고' },
      { branch_id: '본사', list_name: '본사 완제품창고' },
      { branch_id: '강원지점', list_name: '원주 자재창고' },
    ];

    const sorted = sortWarehouseLists(rawLists);

    expect(sorted.map(s => `[${s.branch_id}] ${s.list_name}`)).toEqual([
      '[공통] 전사 공용물류',
      '[본사] 본사 완제품창고',
      '[본사] 본사 자재창고',
      '[강원지점] 원주 자재창고',
      '[부산지점] 부산 1창고',
      '[부산지점] 부산 2창고',
      '[부산지점] 부산 10창고',
    ]);
  });
});
