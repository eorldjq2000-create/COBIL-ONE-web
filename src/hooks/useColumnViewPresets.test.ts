import { describe, it, expect } from 'vitest';
import {
  applyColumnWidthUpdate,
  toggleColumnVisibilityState,
  ColumnConfig,
} from './useColumnViewPresets';

const defaultCols: ColumnConfig[] = [
  { id: 'code', label: '품목코드', width: 120, visible: true, minWidth: 60 },
  { id: 'name', label: '품목명', width: 200, visible: true },
  { id: 'price', label: '단가', width: 100, visible: false },
];

describe('useColumnViewPresets (YoungLimWon & NetSuite Column Customization)', () => {
  it('컬럼 너비를 정상 업데이트하고 최소 너비를 보장한다', () => {
    const updated = applyColumnWidthUpdate(defaultCols, 'code', 180);
    expect(updated.find((c) => c.id === 'code')?.width).toBe(180);

    // 최소 너비(60px) 미만으로 줄이려 할 때 방어
    const tooSmall = applyColumnWidthUpdate(defaultCols, 'code', 20);
    expect(tooSmall.find((c) => c.id === 'code')?.width).toBe(60);
  });

  it('컬럼 표시 여부를 정확히 토글한다', () => {
    const toggled = toggleColumnVisibilityState(defaultCols, 'price');
    expect(toggled.find((c) => c.id === 'price')?.visible).toBe(true);

    const toggledAgain = toggleColumnVisibilityState(toggled, 'price');
    expect(toggledAgain.find((c) => c.id === 'price')?.visible).toBe(false);
  });

  it('존재하지 않는 컬럼 ID는 변경하지 않고 원본 구조를 유지한다', () => {
    const unchanged = applyColumnWidthUpdate(defaultCols, 'non_existent', 300);
    expect(unchanged).toEqual(defaultCols);
  });
});
