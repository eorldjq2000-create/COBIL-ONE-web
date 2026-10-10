import { describe, it, expect } from 'vitest';
import { toTimelineRow, buildTrace, TYPE_DIRECTION } from './lotTimeline';

describe('lotTimeline', () => {
  it('이력 정렬: at_ms 오름차순(null 먼저), at 같으면 id 순', () => {
    const lot = { id: 'L1', lot_scheme: 'V2', lot_number: 'LN1' };
    const movements = [
      { id: 'MOV_3', type: 'IN', at: 1000 },
      { id: 'MOV_1', type: 'IN', at: null },
      { id: 'MOV_2', type: 'IN', at: 1000 },
    ];
    const trace = buildTrace({
      lot, movements, autoOuts: [], unassigned: [], holds: [], canViewSales: true, nowMs: 2000, truncated: {},
    });
    expect(trace.timeline.map((r: any) => r.id)).toEqual(['MOV_1', 'MOV_2', 'MOV_3']);
  });

  it('AUTO_OUT 은 consumes 에 lotId 있을 때만 포함되고 qty 가 해당 항목 값, 타 LOT 제외', () => {
    const lot = { id: 'L1', lot_scheme: 'V2', lot_number: 'LN1' };
    const autoOuts = [
      { id: 'AO_1', type: 'AUTO_OUT', consumes: [{ lot_id: 'L1', qty: 5, open_qty: 2 }] },
      { id: 'AO_2', type: 'AUTO_OUT', consumes: [{ lot_id: 'L2', qty: 10 }] },
    ];
    const trace = buildTrace({
      lot, movements: [], autoOuts, unassigned: [], holds: [], canViewSales: true, nowMs: 2000, truncated: {},
    });
    expect(trace.timeline).toHaveLength(1);
    expect(trace.timeline[0].id).toBe('AO_1');
    expect(trace.timeline[0].qty).toBe(5);
    expect(trace.timeline[0].open_qty).toBe(2);
  });

  it('direction 표 검증 (ADJUST 는 0)', () => {
    expect(TYPE_DIRECTION['IN']).toBe(1);
    expect(TYPE_DIRECTION['OUT']).toBe(-1);
    expect(TYPE_DIRECTION['AUTO_OUT']).toBe(-1);
    expect(toTimelineRow({ id: 'M1', type: 'ADJUST' }, 'L1')?.direction).toBe(0);
  });

  it('clients 합계·정렬·client_id 없는 OUT 제외', () => {
    const lot = { id: 'L1', lot_scheme: 'V2', lot_number: 'LN1' };
    const movements = [
      { id: 'M1', type: 'OUT', qty: 10, client_id: 'C_12345678', client_name: '고객A', at: 1000 },
      { id: 'M2', type: 'OUT', qty: 20, client_id: 'C_12345678', client_name: '고객A-신', at: 2000 },
      { id: 'M3', type: 'OUT', qty: 5, client_id: 'C_87654321', client_name: '고객B', at: 500 },
      { id: 'M4', type: 'OUT', qty: 100 }, // client_id 없음
    ];
    const trace = buildTrace({
      lot, movements, autoOuts: [], unassigned: [], holds: [], canViewSales: true, nowMs: 3000, truncated: {},
    });
    expect(trace.clients).toHaveLength(2);
    expect(trace.clients[0].client_id).toBe('C_12345678');
    expect(trace.clients[0].qty).toBe(30);
    expect(trace.clients[0].client_name).toBe('고객A-신');
    expect(trace.clients[1].client_id).toBe('C_87654321');
    expect(trace.clients[1].qty).toBe(5);
  });

  it('possible_unassigned 경계: 입고시각 -1ms, 같음, +1ms 및 미지정 입고시각 처리', () => {
    const lot = { id: 'L1', lot_scheme: 'V2', received_at: 1000 };
    const unassigned = [
      { id: 'U1', type: 'OUT_UNASSIGNED', at: 999 },
      { id: 'U2', type: 'OUT_UNASSIGNED', at: 1000 },
      { id: 'U3', type: 'OUT_UNASSIGNED', at: 1001 },
    ];
    const trace = buildTrace({
      lot, movements: [], autoOuts: [], unassigned, holds: [], canViewSales: true, nowMs: 2000, truncated: {},
    });
    expect(trace.possible_unassigned.map((r: any) => r.id)).toEqual(['U2', 'U3']);

    // 입고시각 모름 -> 전부
    const traceNoRec = buildTrace({
      lot: { id: 'L1', lot_scheme: 'V2' }, movements: [], autoOuts: [], unassigned, holds: [], canViewSales: true, nowMs: 2000, truncated: {},
    });
    expect(traceNoRec.possible_unassigned).toHaveLength(3);
  });

  it('옛 LOT 은 timeline 및 possible_unassigned 가 빈 배열', () => {
    const lot = { id: 'L_OLD', lot_scheme: 'LEGACY' };
    const movements = [{ id: 'M1', type: 'IN', at: 1000 }];
    const trace = buildTrace({
      lot, movements, autoOuts: [], unassigned: [], holds: [], canViewSales: true, nowMs: 2000, truncated: {},
    });
    expect(trace.timeline).toEqual([]);
    expect(trace.possible_unassigned).toEqual([]);
    expect(trace.lot.lot_scheme).toBe('LEGACY');
  });

  it('S 거짓: JSON 에 실제 client_id·client_name 없음, S 참: 둘 다 있음', () => {
    const lot = { id: 'L1', lot_scheme: 'V2' };
    const movements = [
      { id: 'M1', type: 'OUT', qty: 10, client_id: 'CLNT_SEC_9999', client_name: '비밀거래처', at: 1000 },
    ];
    const traceNoSales = buildTrace({
      lot, movements, autoOuts: [], unassigned: [], holds: [], canViewSales: false, nowMs: 2000, truncated: {},
    });
    const jsonNoSales = JSON.stringify(traceNoSales);
    expect(jsonNoSales).not.toContain('CLNT_SEC_9999');
    expect(jsonNoSales).not.toContain('비밀거래처');
    expect(jsonNoSales).toContain('거래처 ●●●(…9999)');

    const traceSales = buildTrace({
      lot, movements, autoOuts: [], unassigned: [], holds: [], canViewSales: true, nowMs: 2000, truncated: {},
    });
    const jsonSales = JSON.stringify(traceSales);
    expect(jsonSales).toContain('CLNT_SEC_9999');
    expect(jsonSales).toContain('비밀거래처');
  });

  it('holds 에 작성자 uid 없음 및 movement 허용 외 필드 제외', () => {
    const lot = { id: 'L1', lot_scheme: 'V2' };
    const movements = [
      { id: 'M1', type: 'IN', approval: 'YES', by: 'user_xyz', company_code: 'CC', at: 1000 },
    ];
    const holds = [
      { hold_number: 'H1', hold_qty: 2, created_by_uid: 'secret_user', reason: '불량' },
    ];
    const trace = buildTrace({
      lot, movements, autoOuts: [], unassigned: [], holds, canViewSales: true, nowMs: 2000, truncated: {},
    });
    expect(trace.holds[0]).toEqual({
      hold_number: 'H1', hold_qty: 2, reason: '불량', status: null, source: null, created_at: null,
    });
    expect((trace.holds[0] as any).created_by_uid).toBeUndefined();

    const mRow = trace.timeline[0];
    expect(mRow.approval).toBeUndefined();
    expect(mRow.by).toBeUndefined();
    expect(mRow.company_code).toBeUndefined();
  });
});
