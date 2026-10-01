import { describe, expect, it } from 'vitest';
import { mapClientReceivables } from './useClientReceivables';

describe('mapClientReceivables', () => {
  it('배열이 아닌 값이 들어오면 빈 배열을 반환한다', () => {
    expect(mapClientReceivables(null)).toEqual([]);
    expect(mapClientReceivables(undefined)).toEqual([]);
    expect(mapClientReceivables({})).toEqual([]);
  });

  it('API 응답 객체 배열을 UI 호환 { client_id, name, totalSales, totalCollected, receivable } 모양으로 변환한다', () => {
    const apiClients = [
      {
        client_id: 'client-001',
        client_name: '대한상사',
        totalSales: 150000,
        totalCollected: 100000,
        receivable: 50000,
        lastActivityAt: '2026-09-10',
      },
    ];

    const result = mapClientReceivables(apiClients);
    expect(result).toHaveLength(1);
    expect(result[0]).toEqual({
      client_id: 'client-001',
      name: '대한상사',
      totalSales: 150000,
      totalCollected: 100000,
      receivable: 50000,
      lastActivityAt: '2026-09-10',
    });
  });

  it('client_id 가 없는 옛 기록은 client_id: null 로 매핑한다', () => {
    const apiClients = [
      {
        client_id: null,
        client_name: '무명상사',
        totalSales: 20000,
        totalCollected: 20000,
      },
    ];

    const result = mapClientReceivables(apiClients);
    expect(result[0].client_id).toBeNull();
    expect(result[0].name).toBe('무명상사');
    expect(result[0].receivable).toBe(0);
  });

  it('receivable 필드가 생략되어도 totalSales - totalCollected 로 자동 계산한다', () => {
    const apiClients = [
      {
        client_id: 'c-auto',
        client_name: '자동계산사',
        totalSales: 80000,
        totalCollected: 30000,
      },
    ];

    const result = mapClientReceivables(apiClients);
    expect(result[0].receivable).toBe(50000);
  });
});
