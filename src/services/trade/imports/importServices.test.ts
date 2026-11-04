import { describe, it, expect, vi, beforeEach } from 'vitest';
import { createImportShipment, getImportShipment, updateShipmentDetails } from './importShipmentCrud';
import { recordCustomsDeclaration } from './importCustomsService';
import { recordImportCosts } from './importCostsService';
import { receiveImportShipment } from './importReceiveService';
import { settleImportPayment } from './importSettleService';

const mockDb = new Map<string, any>();
const docRef = (p: string) => ({
  path: p, id: p.split('/').pop()!,
  get: vi.fn(async () => ({ exists: mockDb.has(p), data: () => mockDb.get(p), id: p.split('/').pop()! })),
  set: vi.fn(async (d: any) => { mockDb.set(p, { ...d, id: p.split('/').pop()! }); }),
  update: vi.fn(async (d: any) => { mockDb.set(p, { ...(mockDb.get(p) || {}), ...d }); }),
});

vi.mock('firebase-admin/firestore', () => ({
  getFirestore: vi.fn(() => ({
    collection: vi.fn(() => ({
      doc: vi.fn((id?: string) => ({
        collection: (sub: string) => ({
          doc: (dId?: string) => docRef(`Companies/${id || 'test'}/${sub}/${dId || 'auto1'}`),
          where: vi.fn().mockReturnThis(), orderBy: vi.fn().mockReturnThis(), limit: vi.fn().mockReturnThis(),
          get: vi.fn(async () => ({ docs: Array.from(mockDb.entries()).map(([k, v]) => ({ id: k.split('/').pop()!, data: () => v })) })),
        }),
      })),
    })),
    runTransaction: vi.fn(async (fn: any) => fn({
      get: vi.fn(async (r: any) => r.get()), set: vi.fn((r: any, d: any) => r.set(d)), update: vi.fn((r: any, d: any) => r.update(d)),
    })),
  })),
  FieldValue: { serverTimestamp: vi.fn(() => 'SERVER_TIMESTAMP') },
}));

vi.mock('@/lib/finance/monthLock', () => ({
  assertMonthOpen: vi.fn(async (_db, _cc, date) => {
    if (String(date).startsWith('2026-01')) throw new Error('2026-01은 회계 마감된 달입니다');
  }),
}));

describe('Import Services Workflow', () => {
  const cc = 'test-co', uid = 'u1';
  beforeEach(() => { mockDb.clear(); });

  async function createArrived() {
    const s = await createImportShipment(cc, {
      supplier_id: 'S1', supplier_name: 'ACME', fx_rate_at_po: 1380,
      lines: [{ item_id: 'I1', item_name: '센서A', qty: 1000, unit_price_foreign: 10, amount_foreign: 10000 }],
    }, uid);
    await updateShipmentDetails(cc, s.id, { status: 'SHIPPED', bl_no: 'MSKU1234' });
    await updateShipmentDetails(cc, s.id, { status: 'ARRIVED', arrived_at: '2026-11-04' });
    return s;
  }

  it('1. 발주 연결 수입 건 생성: ORDERED', async () => {
    const s = await createImportShipment(cc, {
      po_ids: ['PO-1'], supplier_id: 'S1', supplier_name: 'ACME', fx_rate_at_po: 1380,
      lines: [{ item_id: 'I1', item_name: '센서A', qty: 1000, unit_price_foreign: 10, amount_foreign: 10000 }],
    }, uid);
    expect(s.status).toBe('ORDERED');
    expect(s.shipment_no).toMatch(/^IM-/);
    const r = await getImportShipment(cc, s.id);
    expect(r?.id).toBe(s.id);
  });

  it('2. 통관 신고 등록: CLEARED 및 관세 배분', async () => {
    const s = await createArrived();
    const c = await recordCustomsDeclaration(cc, s.id, {
      declaration_no: '12345-26-100001U', cleared_at: '2026-11-04', duty: 1104000, vat: 1490400, fee: 20000,
    });
    expect(c.status).toBe('CLEARED');
    expect(c.lines[0].allocated_duty_krw).toBe(1104000);
  });

  it('3. 부대비용 등록: 운임 추가 후 입고단가 재계산', async () => {
    const s = await createArrived();
    await recordCustomsDeclaration(cc, s.id, { declaration_no: '12345', cleared_at: '2026-11-04', duty: 1104000, vat: 0, fee: 0 });
    const u = await recordImportCosts(cc, s.id, [{ type: 'FREIGHT', amount_krw: 420000 }]);
    expect(u.lines[0].landed_unit_cost_krw).toBe(15324);
  });

  it('4. 입고 처리: 이동평균 및 재고 반영 후 RECEIVED 전이', async () => {
    mockDb.set(`Companies/${cc}/Items/I1`, { quantity: 500, moving_average_cost: 12000 });
    const s = await createArrived();
    await recordCustomsDeclaration(cc, s.id, { declaration_no: '12345', cleared_at: '2026-11-04', duty: 1104000, vat: 0, fee: 0 });
    await recordImportCosts(cc, s.id, [{ type: 'FREIGHT', amount_krw: 420000 }]);
    const r = await receiveImportShipment(cc, s.id, uid, { received_date: '2026-11-04' });
    expect(r.status).toBe('RECEIVED');
    expect(mockDb.get(`Companies/${cc}/Items/I1`).quantity).toBe(1500);
  });

  it('5. 외화 결제: 월 마감 확인 및 외환차손익 전표 발행, CLOSED 전이', async () => {
    const s = await createArrived();
    mockDb.set(`Companies/${cc}/ImportShipments/${s.id}`, { ...mockDb.get(`Companies/${cc}/ImportShipments/${s.id}`), status: 'RECEIVED' });
    const res = await settleImportPayment(cc, s.id, uid, { settlement_rate: 1395, settled_date: '2026-11-04' });
    expect(res.shipment.status).toBe('CLOSED');
    expect(res.fx_settlement.fx_type).toBe('FX_LOSS');
    expect(res.fx_settlement.fx_diff_krw).toBe(-150000);
    await expect(settleImportPayment(cc, s.id, uid, { settlement_rate: 1395, settled_date: '2026-01-15' })).rejects.toThrow('회계 마감된 달');
  });
});
