import { describe, it, expect, vi, beforeEach } from 'vitest';
import { NextRequest } from 'next/server';
import { POST as executePost } from './inspections/[id]/execute/route';
import { POST as concessionPost } from './inspections/[id]/concession/route';
import { POST as holdsPost } from './lots/holds/route';
import { writeQmsInboundInTx } from '@/lib/qms/inboundQuality';

const mocks = vi.hoisted(() => ({
  verifyUser: vi.fn(), getAdminDb: vi.fn(), generateDocNumber: vi.fn(),
  isConcessionApprover: vi.fn(), qmsDenied: vi.fn(), checkModuleEntitlement: vi.fn(), checkWritePermission: vi.fn(),
}));

vi.mock('@/lib/api-auth', () => ({ verifyUser: mocks.verifyUser }));
vi.mock('@/lib/firebase-admin', () => ({ getAdminDb: mocks.getAdminDb, getAdminAuth: vi.fn(), initAdmin: vi.fn() }));
vi.mock('@/lib/counters/docCounters', () => ({ generateDocNumber: mocks.generateDocNumber }));
vi.mock('@/lib/qms/qmsPermission', () => ({ qmsDenied: mocks.qmsDenied, isConcessionApprover: mocks.isConcessionApprover }));
vi.mock('@/lib/moduleEntitlement', () => ({ checkModuleEntitlement: mocks.checkModuleEntitlement }));
vi.mock('@/utils/permissions/serverPermissions', () => ({
  checkViewPermission: vi.fn().mockResolvedValue(true), checkWritePermission: mocks.checkWritePermission,
}));
vi.mock('@/lib/audit/wormLogger', () => ({ logWORMEvent: vi.fn().mockResolvedValue({}) }));

describe('QMS I2b - qc_hold_qty lifecycle tests', () => {
  let mockTx: any;
  let mockCompanyRef: any;

  beforeEach(() => {
    vi.clearAllMocks();
    mockTx = { get: vi.fn(), set: vi.fn(), update: vi.fn() };
    const makeQueryObj = () => ({
      _isQuery: true,
      doc: vi.fn((subId?: string) => ({ id: subId || 'sub-id', collection: vi.fn(() => makeQueryObj()) })),
      where: vi.fn(() => makeQueryObj()),
      limit: vi.fn(() => makeQueryObj()),
    });
    mockCompanyRef = {
      collection: vi.fn(() => makeQueryObj()),
    };
    mocks.getAdminDb.mockReturnValue({
      collection: vi.fn((c: string) => (c === 'Companies' ? { doc: vi.fn(() => mockCompanyRef) } : mockCompanyRef.collection(c))),
      runTransaction: vi.fn(async (cb: (tx: any) => Promise<unknown>) => cb(mockTx)),
    });
    mocks.verifyUser.mockResolvedValue({
      status: 200, userData: { company_code: 'C1', role: 'admin', uid: 'u1', user_name: '테스터' }, uid: 'u1',
    });
    mocks.qmsDenied.mockResolvedValue(null);
    mocks.isConcessionApprover.mockResolvedValue(true);
    mocks.checkModuleEntitlement.mockResolvedValue({ allowed: true });
    mocks.checkWritePermission.mockResolvedValue(true);
    mocks.generateDocNumber.mockResolvedValue('DOC-001');
  });

  it('1. inbound: pending inspection increments item qc_hold_qty; released does not', async () => {
    mockTx.get.mockResolvedValue({ exists: true, data: () => ({ quantity: 50, qc_hold_qty: 0 }) });
    const inboundRef = { id: 'IB_001' } as any;

    // 1-A: hasSpec = true -> adjustQcHoldInTx called via tx.set
    writeQmsInboundInTx(
      mockTx, mockCompanyRef,
      { qmsSubscribed: true, itemSpecs: { 'SKU-A': { specId: 'SPEC-1', version: 1 } } },
      inboundRef, { warehouse_id: 'wh-1' },
      [{ item_id: 'SKU-A', good_qty: 20, inventory_item_id: 'item-1' }],
      'u1'
    );
    const holdSetsA = mockTx.set.mock.calls.filter((c: any[]) => c[1]?.qc_hold_qty !== undefined);
    expect(holdSetsA.length).toBe(1);

    // 1-B: hasSpec = false -> no hold adjustment
    mockTx.set.mockClear();
    writeQmsInboundInTx(
      mockTx, mockCompanyRef,
      { qmsSubscribed: true, itemSpecs: { 'SKU-B': null } },
      inboundRef, { warehouse_id: 'wh-1' },
      [{ item_id: 'SKU-B', good_qty: 15, inventory_item_id: 'item-2' }],
      'u1'
    );
    const holdSetsB = mockTx.set.mock.calls.filter((c: any[]) => c[1]?.qc_hold_qty !== undefined);
    expect(holdSetsB.length).toBe(0);
  });

  it('2. execute: PASS decrements pending lot qty; FAIL maintains hold', async () => {
    mockTx.get.mockImplementation(async (ref: any) => {
      const id = String(ref?.id || '').toLowerCase();
      if (id.includes('insp-1')) {
        return { exists: true, data: () => ({ status: 'PENDING_INSPECTION', lot_id: 'lot-1', lot_size: 1, item_code: 'SKU-1' }) };
      }
      if (id.includes('spec-1')) {
        return {
          exists: true, id: 'spec-1',
          data: () => ({
            active: true, item_key: 'SKU-1', aql_level: 'II', aql_value: 2.5,
            items: [{ item_no: 1, name: '외관', type: 'PASS_FAIL', critical: true }],
          }),
        };
      }
      if (id.includes('lot-1')) {
        return {
          exists: true, id: 'lot-1',
          data: () => ({ quantity: 1, quality_status: 'PENDING_INSPECTION', inventory_item_id: 'item-1', inventory_list_id: 'wh-1' }),
        };
      }
      return { exists: true, data: () => ({ qc_hold_qty: 1, quantity: 10 }) };
    });

    const passReq = new NextRequest('http://localhost/api/qms/inspections/INSP-1/execute', {
      method: 'POST', body: JSON.stringify({ spec_id: 'spec-1', samples: [{ '1': 'OK' }] }),
    });
    const passRes = await executePost(passReq, { params: Promise.resolve({ id: 'INSP-1' }) });
    expect(passRes.status).toBe(200);
    const passQcSets = mockTx.set.mock.calls.filter((c: any[]) => c[1]?.qc_hold_qty !== undefined);
    expect(passQcSets.length).toBeGreaterThan(0);

    // FAIL maintains hold
    mockTx.set.mockClear();
    mockTx.get.mockImplementation(async (ref: any) => {
      const id = String(ref?.id || '').toLowerCase();
      if (id.includes('insp-2')) {
        return { exists: true, data: () => ({ status: 'PENDING_INSPECTION', lot_id: 'lot-1', lot_size: 1, item_code: 'SKU-1' }) };
      }
      if (id.includes('spec-1')) {
        return {
          exists: true, id: 'spec-1',
          data: () => ({
            active: true, item_key: 'SKU-1', aql_level: 'II', aql_value: 2.5,
            items: [{ item_no: 1, name: '외관', type: 'PASS_FAIL', critical: true }],
          }),
        };
      }
      if (id.includes('lot-1')) {
        return {
          exists: true, id: 'lot-1',
          data: () => ({ quantity: 1, hold_qty: 0, quality_status: 'PENDING_INSPECTION', inventory_item_id: 'item-1', inventory_list_id: 'wh-1' }),
        };
      }
      return { exists: true, data: () => ({ qc_hold_qty: 1, quantity: 10 }) };
    });

    const failReq = new NextRequest('http://localhost/api/qms/inspections/INSP-2/execute', {
      method: 'POST', body: JSON.stringify({ spec_id: 'spec-1', samples: [{ '1': 'NG' }] }),
    });
    const failRes = await executePost(failReq, { params: Promise.resolve({ id: 'INSP-2' }) });
    expect(failRes.status).toBe(200);
    expect(mockTx.set.mock.calls.filter((c: any[]) => c[1]?.qc_hold_qty !== undefined).length).toBe(0);
  });

  it('3. concession: approval decrements qc_hold_qty by releasedQtySum', async () => {
    mockTx.get.mockImplementation(async (ref: any) => {
      const id = String(ref?.id || '').toLowerCase();
      if (ref?._isQuery || ref?.where) return { docs: [{ ref: { id: 'hold-1' }, data: () => ({ status: 'HELD', hold_qty: 10 }) }] };
      if (id.includes('insp')) return {
        exists: true, data: () => ({ status: 'NCR_TRIGGERED', judgment: 'FAIL', lot_id: 'lot-1', inspector_id: 'other-user' }),
      };
      if (id.includes('lot-1')) return {
        exists: true, id: 'lot-1',
        data: () => ({ quantity: 10, hold_qty: 10, quality_status: 'HELD', inventory_item_id: 'item-1', inventory_list_id: 'wh-1' }),
      };
      return { exists: true, data: () => ({ qc_hold_qty: 10, quantity: 50 }) };
    });

    const req = new NextRequest('http://localhost/api/qms/inspections/INSP-1/concession', {
      method: 'POST', body: JSON.stringify({ reason: '특채 승인 테스트 사유입니다 10자 이상' }),
    });
    const res = await concessionPost(req, { params: Promise.resolve({ id: 'INSP-1' }) });
    expect(res.status).toBe(200);
    expect(mockTx.set.mock.calls.filter((c: any[]) => c[1]?.qc_hold_qty !== undefined).length).toBeGreaterThan(0);
  });

  it('4. manual holds: HOLD increments qc_hold_qty, RELEASE decrements qc_hold_qty', async () => {
    mockTx.get.mockImplementation(async (ref: any) => {
      const id = String(ref?.id || '').toLowerCase();
      if (id.includes('hold-1')) return { exists: true, data: () => ({ status: 'HELD', hold_qty: 5 }) };
      if (id.includes('lot-1')) {
        return {
          exists: true, id: 'lot-1',
          data: () => ({ quantity: 20, hold_qty: 0, quality_status: 'RELEASED', inventory_item_id: 'item-1', inventory_list_id: 'wh-1' }),
        };
      }
      return { exists: true, data: () => ({ qc_hold_qty: 5, quantity: 20 }) };
    });

    const holdReq = new NextRequest('http://localhost/api/qms/lots/holds', {
      method: 'POST', body: JSON.stringify({ lot_id: 'lot-1', hold_qty: 5, action: 'HOLD' }),
    });
    const holdRes = await holdsPost(holdReq);
    expect(holdRes.status).toBe(200);
    const holdSets = mockTx.set.mock.calls.filter((c: any[]) => c[1]?.qc_hold_qty !== undefined);
    expect(holdSets.length).toBe(1);

    const relReq = new NextRequest('http://localhost/api/qms/lots/holds', {
      method: 'POST', body: JSON.stringify({ lot_id: 'lot-1', hold_id: 'hold-1', action: 'RELEASE' }),
    });
    const relRes = await holdsPost(relReq);
    expect(relRes.status).toBe(200);
    const relSets = mockTx.set.mock.calls.filter((c: any[]) => c[1]?.qc_hold_qty !== undefined);
    expect(relSets.length).toBe(2);
  });
});
