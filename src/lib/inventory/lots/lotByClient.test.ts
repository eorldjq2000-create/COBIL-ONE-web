import { describe, it, expect } from 'vitest';
import { parseRange, buildByClient } from './lotByClient';

describe('lotByClient - parseRange', () => {
  it('기본값(어제 23:59 KST·오늘 00:00 KST 경계 nowMs)', () => {
    const tYesterday = Date.parse('2026-10-09T14:59:59.000Z');
    const resY = parseRange(null, null, tYesterday);
    expect(resY.ok).toBe(true);
    if (resY.ok) {
      expect(resY.to).toBe('2026-10-09');
      expect(resY.from).toBe('2025-10-09');
    }

    const tToday = Date.parse('2026-10-09T15:00:00.000Z');
    const resT = parseRange(null, null, tToday);
    expect(resT.ok).toBe(true);
    if (resT.ok) {
      expect(resT.to).toBe('2026-10-10');
      expect(resT.from).toBe('2025-10-10');
    }
  });

  it('from = to (하루) 및 toEndMs = 다음 날 00:00 KST', () => {
    const nowMs = Date.parse('2026-10-10T00:00:00+09:00');
    const res = parseRange('2026-10-10', '2026-10-10', nowMs);
    expect(res.ok).toBe(true);
    if (res.ok) {
      expect(res.from).toBe('2026-10-10');
      expect(res.to).toBe('2026-10-10');
      expect(res.fromMs).toBe(Date.parse('2026-10-10T00:00:00+09:00'));
      expect(res.toEndMs).toBe(Date.parse('2026-10-11T00:00:00+09:00'));
    }
  });

  it('366일 통과 / 367일 거부', () => {
    const nowMs = Date.parse('2026-10-10T00:00:00+09:00');
    expect(parseRange('2024-01-01', '2025-01-01', nowMs).ok).toBe(true); // 366일
    expect(parseRange('2024-01-01', '2025-01-02', nowMs).ok).toBe(false); // 367일
  });

  it('from > to 거부', () => {
    const nowMs = Date.parse('2026-10-10T00:00:00+09:00');
    expect(parseRange('2026-10-11', '2026-10-10', nowMs).ok).toBe(false);
  });

  it('2026-02-30·2026-13-01·2026-1-1·빈 문자열 거부', () => {
    const nowMs = Date.parse('2026-10-10T00:00:00+09:00');
    expect(parseRange('2026-02-30', '2026-03-01', nowMs).ok).toBe(false);
    expect(parseRange('2026-01-01', '2026-13-01', nowMs).ok).toBe(false);
    expect(parseRange('2026-1-1', '2026-10-10', nowMs).ok).toBe(false);
    expect(parseRange('', '2026-10-10', nowMs).ok).toBe(true);
    expect(parseRange('invalid', '2026-10-10', nowMs).ok).toBe(false);
  });
});

describe('lotByClient - buildByClient', () => {
  it('OUT·RETRO_OUT 만 rows, OUT_UNASSIGNED 는 unassigned, OUT_DIRECT·IN 무시', () => {
    const movements = [
      { id: 'M1', type: 'OUT', lot_id: 'L1', lot_number: 'LN1', qty: 10, shipped_date: '2026-10-01', at: 100 },
      { id: 'M2', type: 'RETRO_OUT', lot_id: 'L2', lot_number: 'LN2', qty: 5, shipped_date: '2026-10-02', at: 90 },
      { id: 'M3', type: 'OUT_UNASSIGNED', qty: 7, open_qty: 3, unresolved: true, shipped_date: '2026-10-03', at: 80 },
      { id: 'M4', type: 'OUT_DIRECT', qty: 2, at: 70 },
      { id: 'M5', type: 'IN', lot_id: 'L3', qty: 20, at: 60 },
    ];
    const expiries = new Map([['L1', '2027-05-01'], ['L2', '2027-06-01']]);
    const result = buildByClient({
      movements,
      expiries,
      scope: 'ALL',
      clientId: 'CLI_1',
      from: '2026-01-01',
      to: '2026-10-10',
      truncated: false,
    });

    expect(result.rows).toHaveLength(2);
    expect(result.rows.map((r) => r.id)).toEqual(['M1', 'M2']);
    expect(result.rows[0].expiration_date).toBe('2027-05-01');
    expect(result.rows[1].expiration_date).toBe('2027-06-01');
    expect(result.unassigned).toHaveLength(1);
    expect(result.unassigned[0].id).toBe('M3');
    expect(result.unassigned[0].qty).toBe(7);
    expect(result.unassigned[0].open_qty).toBe(3);
    expect(result.unassigned[0].unresolved).toBe(true);
  });

  it('lot_id 없는 OUT 제외', () => {
    const movements = [
      { id: 'M1', type: 'OUT', lot_id: '', qty: 10, at: 100 },
      { id: 'M2', type: 'OUT', lot_id: null, qty: 10, at: 90 },
      { id: 'M3', type: 'OUT', lot_id: 'L_VALID', lot_number: 'LN', qty: 10, at: 80 },
    ];
    const result = buildByClient({
      movements,
      expiries: new Map([['L_VALID', '2027-01-01']]),
      scope: 'ALL',
      clientId: 'C1',
      from: '2026-01-01',
      to: '2026-10-10',
      truncated: false,
    });
    expect(result.rows).toHaveLength(1);
    expect(result.rows[0].id).toBe('M3');
  });

  it('지점 격리 scope 로 타 지점 이동 제외', () => {
    const movements = [
      { id: 'M1', type: 'OUT', lot_id: 'L1', branch_uid: 'B_MY', at: 100 },
      { id: 'M2', type: 'OUT', lot_id: 'L2', branch_uid: 'B_OTHER', at: 90 },
    ];
    const result = buildByClient({
      movements,
      expiries: new Map(),
      scope: ['B_MY'],
      clientId: 'C1',
      from: '2026-01-01',
      to: '2026-10-10',
      truncated: false,
    });
    expect(result.rows).toHaveLength(1);
    expect(result.rows[0].id).toBe('M1');
  });

  it('만료일 맵에 없는 lot -> null', () => {
    const movements = [{ id: 'M1', type: 'OUT', lot_id: 'LOT_NO_MAP', at: 100 }];
    const result = buildByClient({
      movements,
      expiries: new Map(),
      scope: 'ALL',
      clientId: 'C1',
      from: '2026-01-01',
      to: '2026-10-10',
      truncated: false,
    });
    expect(result.rows[0].expiration_date).toBeNull();
  });

  it('가장 최근 행의 이름', () => {
    const movements = [
      { id: 'M1', type: 'OUT', lot_id: 'L1', client_name: '과거 거래처명', at: 1000 },
      { id: 'M2', type: 'OUT', lot_id: 'L2', client_name: '최신 거래처명', at: 2000 },
    ];
    const result = buildByClient({
      movements,
      expiries: new Map(),
      scope: 'ALL',
      clientId: 'C1',
      from: '2026-01-01',
      to: '2026-10-10',
      truncated: false,
    });
    expect(result.client.client_name).toBe('최신 거래처명');
  });

  it('원본의 허용 외 필드(by·approval·company_code·sales_order_id)가 결과에 없음', () => {
    const movements = [
      {
        id: 'M1',
        type: 'OUT',
        lot_id: 'L1',
        by: 'user_secret',
        approval: { approved: true },
        company_code: 'CC_SECRET',
        sales_order_id: 'SO_SECRET',
        at: 100,
      },
      {
        id: 'M2',
        type: 'OUT_UNASSIGNED',
        by: 'user_secret',
        approval: { approved: true },
        company_code: 'CC_SECRET',
        sales_order_id: 'SO_SECRET',
        at: 90,
      },
    ];
    const result = buildByClient({
      movements,
      expiries: new Map(),
      scope: 'ALL',
      clientId: 'C1',
      from: '2026-01-01',
      to: '2026-10-10',
      truncated: false,
    });

    const rowKeys = Object.keys(result.rows[0]);
    expect(rowKeys).not.toContain('by');
    expect(rowKeys).not.toContain('approval');
    expect(rowKeys).not.toContain('company_code');
    expect(rowKeys).not.toContain('sales_order_id');

    const unassignedKeys = Object.keys(result.unassigned[0]);
    expect(unassignedKeys).not.toContain('by');
    expect(unassignedKeys).not.toContain('approval');
    expect(unassignedKeys).not.toContain('company_code');
    expect(unassignedKeys).not.toContain('sales_order_id');
  });
});
