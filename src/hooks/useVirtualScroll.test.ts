import { describe, it, expect } from 'vitest';
import { calculateVirtualWindow } from './useVirtualScroll';

describe('calculateVirtualWindow (SAP-grade Table Virtualization)', () => {
  it('초기 스크롤(0px) 위치에서 첫 화면 인덱스를 정상 계산한다', () => {
    const result = calculateVirtualWindow(0, 10000, 40, 400, 5);

    expect(result.totalHeight).toBe(400000);
    expect(result.startIndex).toBe(0);
    expect(result.endIndex).toBe(15); // 10 visible + 5 overscan
    expect(result.items.length).toBe(15);
    expect(result.items[0].index).toBe(0);
    expect(result.items[0].offsetTop).toBe(0);
  });

  it('4000px 스크롤 이동 시 노출 인덱스를 실시간으로 재계산한다', () => {
    // 4000px = 100번째 아이템
    const result = calculateVirtualWindow(4000, 10000, 40, 400, 5);

    expect(result.startIndex).toBe(95); // 100 - 5
    expect(result.endIndex).toBe(115); // 100 + 10 + 5
    expect(result.items[0].index).toBe(95);
    expect(result.items[0].offsetTop).toBe(95 * 40);
  });

  it('아이템이 0개일 때 안전하게 빈 배열을 반환한다', () => {
    const result = calculateVirtualWindow(0, 0, 40, 400);

    expect(result.totalHeight).toBe(0);
    expect(result.items).toEqual([]);
    expect(result.startIndex).toBe(0);
    expect(result.endIndex).toBe(0);
  });
});
