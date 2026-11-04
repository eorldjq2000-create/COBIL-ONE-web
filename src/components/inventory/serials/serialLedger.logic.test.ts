import { describe, it, expect } from 'vitest';
import { filterSerials, isWarrantyExpired, parseSerialInputList } from './serialLedger.logic';
import { SerialItem } from './types';

describe('serialLedger.logic', () => {
  const dummyList: SerialItem[] = [
    {
      id: 'it1__SN1',
      item_id: 'it1',
      item_name: '공기청정기',
      serial: 'SN1',
      status: 'IN',
      warehouse_id: 'WH1',
    },
    {
      id: 'it1__SN2',
      item_id: 'it1',
      item_name: '공기청정기',
      serial: 'SN2',
      status: 'SHIPPED',
      client_name: '한빛상사',
      warranty_until: '2025-01-01',
    },
    {
      id: 'it2__SN3',
      item_id: 'it2',
      item_name: '필터세트',
      serial: 'SN3',
      status: 'RETURNED',
      warranty_until: '2099-12-31',
    },
  ];

  it('상태 필터링 (IN, SHIPPED, RETURNED)', () => {
    expect(filterSerials(dummyList, '', 'IN')).toHaveLength(1);
    expect(filterSerials(dummyList, '', 'SHIPPED')).toHaveLength(1);
    expect(filterSerials(dummyList, '', 'ALL')).toHaveLength(3);
  });

  it('검색어 필터링 (시리얼, 품목명, 거래처)', () => {
    expect(filterSerials(dummyList, 'SN1', 'ALL')).toHaveLength(1);
    expect(filterSerials(dummyList, '한빛', 'ALL')).toHaveLength(1);
    expect(filterSerials(dummyList, '공기청정기', 'ALL')).toHaveLength(2);
    expect(filterSerials(dummyList, '없는시리얼', 'ALL')).toHaveLength(0);
  });

  it('보증 만료 여부 판정', () => {
    const fixedNow = new Date('2026-11-04T00:00:00Z');
    expect(isWarrantyExpired('2025-01-01', fixedNow)).toBe(true);
    expect(isWarrantyExpired('2099-12-31', fixedNow)).toBe(false);
    expect(isWarrantyExpired(null, fixedNow)).toBe(false);
  });

  it('시리얼 텍스트 입력 파싱 (줄바꿈, 쉼표, 공백 구분)', () => {
    const text = 'SN-01\nSN-02, SN-03   SN-04\n\n';
    expect(parseSerialInputList(text)).toEqual(['SN-01', 'SN-02', 'SN-03', 'SN-04']);
    expect(parseSerialInputList('')).toEqual([]);
  });
});
