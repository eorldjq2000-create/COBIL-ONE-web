import { describe, it, expect } from 'vitest';
import { calculateVirtualWindow } from './useVirtualScroll';

describe('calculateVirtualWindow (Virtual Scroll Window Calculation)', () => {
  it('10만 개의 아이템 중 현재 뷰포트에 해당하는 슬라이스만 정확히 계산한다', () => {
    const totalItems = 100000;
    const itemHeight = 40; // 40px
    const containerHeight = 400; // 10개 보임
    const scrollTop = 4000; // 100번째 아이템 위치
    const overscan = 8;

    const result = calculateVirtualWindow(
      scrollTop,
      totalItems,
      itemHeight,
      containerHeight,
      overscan
    );

    expect(result.totalHeight).toBe(4000000);
    expect(result.startIndex).toBe(92); // 100 - 8 = 92
    expect(result.endIndex).toBe(118); // 100 + 10 + 8 = 118
    expect(result.items.length).toBe(26);
    expect(result.items[0].offsetTop).toBe(92 * 40);
  });

  it('아이템 수가 0개일 때 빈 결과를 안전하게 반환한다', () => {
    const result = calculateVirtualWindow(0, 0, 40, 400, 8);
    expect(result.startIndex).toBe(0);
    expect(result.endIndex).toBe(0);
    expect(result.totalHeight).toBe(0);
    expect(result.items).toEqual([]);
  });

  it('스크롤이 상단(0)일 때 startIndex는 음수가 되지 않고 0을 유지한다', () => {
    const result = calculateVirtualWindow(0, 50, 40, 400, 8);
    expect(result.startIndex).toBe(0);
    expect(result.endIndex).toBe(18); // 0 + 10 + 8
  });
});
