import { describe, it, expect } from 'vitest';
import { planGroup, ImportRow } from './priceListImport';

describe('priceListImport 2차 수정 검증 (Item 9)', () => {
  it('한 묶음의 여러 행 적용 시 행마다 다른 version을 부여한다', () => {
    const rows: ImportRow[] = [
      {
        row: 2,
        client_id: 'C1',
        item_code: 'SKU1',
        item_name: '품목1',
        unit_price: 1000,
        valid_from: '2026-10-04',
        valid_to: '2026-10-10',
      },
      {
        row: 3,
        client_id: 'C1',
        item_code: 'SKU1',
        item_name: '품목1',
        unit_price: 1200,
        valid_from: '2026-10-11',
        valid_to: '2026-10-20',
      },
      {
        row: 4,
        client_id: 'C1',
        item_code: 'SKU1',
        item_name: '품목1',
        unit_price: 1500,
        valid_from: '2026-10-21',
        valid_to: null,
      },
    ];

    const res = planGroup({ periods: [], rev: 0 }, rows, 'user-1', '2026-10-03');

    expect(res.periods).toHaveLength(3);
    const versions = res.periods.map(p => p.version);
    // 각 행마다 서로 다른 버전(1, 2, 3)을 가져야 함
    expect(versions).toEqual([1, 2, 3]);
    expect(res.rev).toBe(3);
    expect(new Set(versions).size).toBe(3);
  });
});
