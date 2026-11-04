import { describe, it, expect, vi, beforeEach } from 'vitest';
import {
  createServiceTicket,
  assignServiceTicket,
  completeServiceTicket,
  addTicketParts,
  chargeServiceTicket,
  checkSerialWarranty,
} from './ticketService';

vi.mock('@/lib/audit/wormLogger', () => ({
  logWORMEvent: vi.fn().mockResolvedValue({ success: true }),
}));

vi.mock('@/lib/finance/monthLock', () => ({
  assertMonthOpen: vi.fn().mockResolvedValue(true),
}));

describe('ticketService unit tests', () => {
  let mockDb: any;
  let store: Record<string, any>;

  function makeDoc(fullPath: string) {
    const id = fullPath.split('/').pop() || 'auto';
    return {
      id,
      path: fullPath,
      get: vi.fn(async () => ({
        exists: !!store[fullPath],
        data: () => store[fullPath],
      })),
      set: vi.fn(async (data: any) => {
        store[fullPath] = { ...data };
      }),
      update: vi.fn(async (patch: any) => {
        store[fullPath] = { ...store[fullPath], ...patch };
      }),
      collection: (sub: string) => makeCollection(`${fullPath}/${sub}`),
    };
  }

  function makeCollection(colPath: string) {
    return {
      path: colPath,
      doc: (docId?: string) => makeDoc(`${colPath}/${docId || 'auto-id'}`),
      where: () => ({
        get: vi.fn(async () => ({
          docs: Object.entries(store)
            .filter(([k]) => k.startsWith(`${colPath}/`))
            .map(([k, d]) => ({ id: k.split('/').pop(), data: () => d })),
        })),
      }),
    };
  }

  beforeEach(() => {
    store = {};
    mockDb = {
      collection: (name: string) => makeCollection(name),
      runTransaction: vi.fn(async (cb: any) => {
        const tx = {
          get: vi.fn(async (ref: any) => {
            const data = store[ref.path];
            return { exists: !!data, data: () => data };
          }),
          set: vi.fn((ref: any, data: any) => {
            store[ref.path] = { ...data };
          }),
          update: vi.fn((ref: any, patch: any) => {
            store[ref.path] = { ...store[ref.path], ...patch };
          }),
        };
        return cb(tx);
      }),
    };
  });

  it('보증 판정: 대장에 있는 시리얼의 만료일에 따라 IN/OUT/UNKNOWN 판정', async () => {
    store['Companies/COMP_A/Serials/SN-VALID'] = { warranty_until: '2029-12-31' };
    const res1 = await checkSerialWarranty(mockDb, 'COMP_A', 'SN-VALID');
    expect(res1.warranty).toBe('IN');

    store['Companies/COMP_A/Serials/SN-EXPIRED'] = { warranty_until: '2020-01-01' };
    const res2 = await checkSerialWarranty(mockDb, 'COMP_A', 'SN-EXPIRED');
    expect(res2.warranty).toBe('OUT');

    const res3 = await checkSerialWarranty(mockDb, 'COMP_A', 'SN-UNKNOWN');
    expect(res3.warranty).toBe('UNKNOWN');
  });

  it('접수 -> 배정 -> 부품 -> 완료 -> 유상청구 전체 라이프사이클 흐름', async () => {
    // 1. 접수
    const ticket = await createServiceTicket(
      mockDb,
      'COMP_A',
      {
        client_id: 'CLI-01',
        client_name: '한빛전자',
        item_id: 'ITEM-AC',
        item_name: '에어컨',
        serial: 'SN-001',
        symptom: '냉방 불량 및 소음',
      },
      { uid: 'user-reception', name: '접수원' }
    );
    expect(ticket.status).toBe('RECEIVED');
    expect(ticket.no).toContain('AS-');

    // 2. 배정
    const assigned = await assignServiceTicket(
      mockDb,
      'COMP_A',
      ticket.id,
      { assignee_uid: 'tech-1', assignee_name: '김기사', mode: 'VISIT' },
      { uid: 'admin-1', name: '관리자' }
    );
    expect(assigned.status).toBe('ASSIGNED');
    expect(assigned.assignee_uid).toBe('tech-1');

    // 3. 부품 출고
    const whItemPath = 'Companies/COMP_A/Lists/WH-MAIN/Items/PART-MOTOR';
    store[whItemPath] = { item_name: 'BLDC 모터', qty: 5, moving_average_cost: 30000 };

    const repaired = await addTicketParts(
      mockDb,
      'COMP_A',
      ticket.id,
      {
        warehouse_id: 'WH-MAIN',
        parts: [{ item_id: 'PART-MOTOR', item_name: 'BLDC 모터', qty: 1, unit_price: 50000 }],
      },
      { uid: 'tech-1', name: '김기사' }
    );
    expect(repaired.status).toBe('IN_REPAIR');
    expect(repaired.parts.length).toBe(1);
    expect(store[whItemPath].qty).toBe(4); // 재고 차감 확인

    // 4. 수리 완료
    const completed = await completeServiceTicket(
      mockDb,
      'COMP_A',
      ticket.id,
      { labor_minutes: 60, labor_rate: 40000, note: '모터 교체 및 시운전 정상' },
      { uid: 'tech-1', name: '김기사' }
    );
    expect(completed.status).toBe('DONE');
    expect(completed.labor_minutes).toBe(60);

    // 5. 유상 청구 (부품 50,000 + 공임 40,000 = 공급가액 90,000, 부가세 9,000 = 합계 99,000 원)
    const charged = await chargeServiceTicket(
      mockDb,
      'COMP_A',
      ticket.id,
      { billing_date: '2026-11-04' },
      { uid: 'admin-1', name: '관리자' },
      true
    );
    expect(charged.status).toBe('CLOSED');
    expect(charged.charge_total).toBe(99000);
    expect(charged.invoice_ref).toBeDefined();
  });
});
