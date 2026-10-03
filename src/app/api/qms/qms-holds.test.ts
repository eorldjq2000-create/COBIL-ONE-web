import { beforeEach, describe, expect, it, vi } from 'vitest';
import { NextRequest } from 'next/server';

const mocks = vi.hoisted(() => ({
  verifyUser: vi.fn(),
  checkModuleEntitlement: vi.fn(),
  getAdminDb: vi.fn(),
}));

vi.mock('@/lib/api-auth', () => ({ verifyUser: mocks.verifyUser }));
vi.mock('@/lib/moduleEntitlement', () => ({ checkModuleEntitlement: mocks.checkModuleEntitlement }));
vi.mock('@/lib/firebase-admin', () => ({ getAdminDb: mocks.getAdminDb }));
// 이 파일은 보류/해제 동작 검증 — 품질(생산) 권한은 있는 사용자로 둔다(권한 거부는 lots/holds/route.perm.test.ts)
vi.mock('@/utils/permissions/serverPermissions', () => ({ checkViewPermission: vi.fn(async () => true), checkWritePermission: vi.fn(async () => true) }));

import { POST as handleLotHoldAction } from './lots/holds/route';
import { PATCH as handleNcrPatch } from './ncrs/route';
import { POST as handleCoaPost } from './coa/route';

const makeReq = (url: string, method: string, body: any) =>
  new NextRequest(url, { method, body: JSON.stringify(body) });

describe('QMS LOT Hold & Release API Suite', () => {
  let mockLotDoc: any;
  let mockTx: any;

  beforeEach(() => {
    vi.clearAllMocks();
    mockLotDoc = { id: 'LOT-999', collection: vi.fn().mockReturnValue({ doc: vi.fn().mockReturnValue({ id: 'hold-123' }) }) };
    mockTx = { get: vi.fn(), set: vi.fn(), update: vi.fn() };
    mocks.getAdminDb.mockReturnValue({
      collection: vi.fn().mockReturnValue({ doc: vi.fn().mockReturnValue({ collection: vi.fn().mockReturnValue({ doc: vi.fn().mockReturnValue(mockLotDoc) }) }) }),
      runTransaction: vi.fn(async (cb) => cb(mockTx)),
    });
  });

  it('rejects request when qms module is not entitled', async () => {
    mocks.verifyUser.mockResolvedValue({ status: 200, userData: { company_code: 'COMP-1', role: 'STAFF' } });
    mocks.checkModuleEntitlement.mockResolvedValue({ allowed: false, reason: 'QMS module inactive' });
    const res = await handleLotHoldAction(makeReq('http://localhost:3000/api/qms/lots/holds', 'POST', { lot_id: 'LOT-1' }));
    expect(res.status).toBe(403);
    expect((await res.json()).error).toBe('QMS module inactive');
  });

  it('successfully applies a quality HOLD on a lot within transaction', async () => {
    mocks.verifyUser.mockResolvedValue({ status: 200, userData: { company_code: 'COMP-1', role: 'QA_MANAGER', uid: 'qa-1', user_name: 'Inspector' } });
    mocks.checkModuleEntitlement.mockResolvedValue({ allowed: true });
    mockTx.get.mockResolvedValue({ exists: true, data: () => ({ quantity: 100, hold_qty: 0, quality_status: 'PASS' }) });
    const res = await handleLotHoldAction(makeReq('http://localhost:3000/api/qms/lots/holds', 'POST', { action: 'HOLD', lot_id: 'LOT-999', hold_qty: 30, reason: 'Scratch', ncr_id: 'NCR-1' }));
    expect(res.status).toBe(200);
    const data = await res.json();
    expect(data.success).toBe(true);
    expect(data.result.new_hold_qty).toBe(30);
  });

  it('rejects HOLD when hold quantity exceeds available lot quantity', async () => {
    mocks.verifyUser.mockResolvedValue({ status: 200, userData: { company_code: 'COMP-1', role: 'QA_MANAGER' } });
    mocks.checkModuleEntitlement.mockResolvedValue({ allowed: true });
    mockTx.get.mockResolvedValue({ exists: true, data: () => ({ quantity: 50, hold_qty: 0 }) });
    const res = await handleLotHoldAction(makeReq('http://localhost:3000/api/qms/lots/holds', 'POST', { action: 'HOLD', lot_id: 'LOT-999', hold_qty: 60 }));
    expect(res.status).toBe(400);
    expect((await res.json()).error).toContain('초과할 수 없습니다');
  });

  it('releases a quality HOLD when valid hold_id is provided', async () => {
    mocks.verifyUser.mockResolvedValue({ status: 200, userData: { company_code: 'COMP-1', role: 'QA_MANAGER', uid: 'qa-1', user_name: 'Inspector' } });
    mocks.checkModuleEntitlement.mockResolvedValue({ allowed: true });
    mockTx.get.mockImplementation(async (ref: any) => ({
      exists: true,
      data: () => (ref === mockLotDoc || !ref?.id || ref.id === 'LOT-999' ? { quantity: 100, hold_qty: 30, quality_status: 'HELD' } : { hold_qty: 30, status: 'HELD' }),
    }));
    const res = await handleLotHoldAction(makeReq('http://localhost:3000/api/qms/lots/holds', 'POST', { action: 'RELEASE', lot_id: 'LOT-999', hold_id: 'hold-123' }));
    expect(res.status).toBe(200);
    expect((await res.json()).result.new_hold_qty).toBe(0);
  });

  it('rejects RELEASE action when hold_id is missing', async () => {
    mocks.verifyUser.mockResolvedValue({ status: 200, userData: { company_code: 'COMP-1', role: 'QA_MANAGER' } });
    mocks.checkModuleEntitlement.mockResolvedValue({ allowed: true });
    mockTx.get.mockResolvedValue({ exists: true, data: () => ({ quantity: 100, hold_qty: 10 }) });
    const res = await handleLotHoldAction(makeReq('http://localhost:3000/api/qms/lots/holds', 'POST', { action: 'RELEASE', lot_id: 'LOT-999' }));
    expect(res.status).toBe(400);
    expect((await res.json()).error).toContain('RELEASE 액션 수행 시 hold_id는 필수 항목입니다');
  });
});

describe('QMS NCR Disposition API Suite', () => {
  let mockTx: any;
  beforeEach(() => {
    vi.clearAllMocks();
    mocks.verifyUser.mockResolvedValue({ status: 200, userData: { company_code: 'COMP-1', uid: 'qa-1', user_name: 'Manager' } });
    mockTx = { get: vi.fn(), set: vi.fn(), update: vi.fn() };
    const workOrdersCol = { doc: vi.fn().mockReturnValue({ id: 'WO-101' }), where: vi.fn().mockReturnValue({ limit: vi.fn().mockReturnValue({ id: 'q-wo' }) }) };
    mocks.getAdminDb.mockReturnValue({
      collection: vi.fn().mockReturnValue({
        doc: vi.fn().mockReturnValue({
          collection: vi.fn((name: string) => (name === 'WorkOrders' ? workOrdersCol : { doc: vi.fn().mockReturnValue({ id: 'doc-1' }) })),
        }),
      }),
      runTransaction: vi.fn(async (cb) => cb(mockTx)),
    });
  });

  it('rejects disposition with 409 when NCR stage is already CLOSED', async () => {
    mockTx.get.mockResolvedValueOnce({ exists: true, data: () => ({ stage: 'CLOSED', affected_qty: 10, disposed_qty_total: 10 }) });
    const res = await handleNcrPatch(makeReq('http://localhost:3000/api/qms/ncrs', 'PATCH', { ncrId: 'NCR-001', disposition: { disposition_type: 'SCRAP', rework_qty: 5 } }));
    expect(res.status).toBe(409);
    expect((await res.json()).error).toContain('종결(CLOSED)된 부적합 보고서는 처분할 수 없습니다');
  });

  it('rejects disposition with 400 when disposition qty exceeds affected_qty', async () => {
    mockTx.get.mockResolvedValueOnce({ exists: true, data: () => ({ stage: 'UNDER_REVIEW', affected_qty: 10, disposed_qty_total: 8 }) });
    const res = await handleNcrPatch(makeReq('http://localhost:3000/api/qms/ncrs', 'PATCH', { ncrId: 'NCR-001', disposition: { disposition_type: 'SCRAP', rework_qty: 5 } }));
    expect(res.status).toBe(400);
    expect((await res.json()).error).toContain('초과할 수 없습니다');
  });

  it('prevents duplicate rework work order creation when a rework work order already exists', async () => {
    mockTx.get.mockResolvedValue({ exists: true, data: () => ({ stage: 'UNDER_REVIEW', affected_qty: 20, disposed_qty_total: 0, rework_work_order_id: 'WO-EXISTING-999' }) });
    const res = await handleNcrPatch(makeReq('http://localhost:3000/api/qms/ncrs', 'PATCH', { ncrId: 'NCR-001', disposition: { disposition_type: 'REWORK', rework_qty: 10 } }));
    expect(res.status).toBe(200);
    expect(mockTx.set).not.toHaveBeenCalled();
    expect((await res.json()).workOrderId).toBe('WO-EXISTING-999');
  });

  it('rejects disposition with 400 and 0 writes when rework_qty is -5', async () => {
    mockTx.get.mockResolvedValueOnce({ exists: true, data: () => ({ stage: 'UNDER_REVIEW', affected_qty: 10, disposed_qty_total: 0 }) });
    const res = await handleNcrPatch(makeReq('http://localhost:3000/api/qms/ncrs', 'PATCH', { ncrId: 'NCR-001', disposition: { disposition_type: 'REWORK', rework_qty: -5 } }));
    expect(res.status).toBe(400);
    expect(mockTx.set).not.toHaveBeenCalled();
    expect(mockTx.update).not.toHaveBeenCalled();
  });

  it('rejects disposition with 400 and 0 writes when rework_qty is 1.5', async () => {
    mockTx.get.mockResolvedValueOnce({ exists: true, data: () => ({ stage: 'UNDER_REVIEW', affected_qty: 10, disposed_qty_total: 0 }) });
    const res = await handleNcrPatch(makeReq('http://localhost:3000/api/qms/ncrs', 'PATCH', { ncrId: 'NCR-001', disposition: { disposition_type: 'REWORK', rework_qty: 1.5 } }));
    expect(res.status).toBe(400);
    expect(mockTx.set).not.toHaveBeenCalled();
    expect(mockTx.update).not.toHaveBeenCalled();
  });

  it('rejects disposition with 400 and 0 writes when rework_qty is "abc"', async () => {
    mockTx.get.mockResolvedValueOnce({ exists: true, data: () => ({ stage: 'UNDER_REVIEW', affected_qty: 10, disposed_qty_total: 0 }) });
    const res = await handleNcrPatch(makeReq('http://localhost:3000/api/qms/ncrs', 'PATCH', { ncrId: 'NCR-001', disposition: { disposition_type: 'REWORK', rework_qty: 'abc' } }));
    expect(res.status).toBe(400);
    expect(mockTx.set).not.toHaveBeenCalled();
    expect(mockTx.update).not.toHaveBeenCalled();
  });

  it('disposes remaining quantity when rework_qty is omitted', async () => {
    mockTx.get.mockResolvedValueOnce({ exists: true, data: () => ({ stage: 'UNDER_REVIEW', affected_qty: 10, disposed_qty_total: 4 }) });
    const res = await handleNcrPatch(makeReq('http://localhost:3000/api/qms/ncrs', 'PATCH', { ncrId: 'NCR-001', disposition: { disposition_type: 'SCRAP' } }));
    expect(res.status).toBe(200);
    expect(mockTx.update).toHaveBeenCalledWith(expect.anything(), expect.objectContaining({
      disposed_qty_total: 10, stage: 'CLOSED', disposition: expect.objectContaining({ rework_qty: 6 }),
    }));
  });
});

describe('QMS CoA Issuance API Suite', () => {
  let mockInspDoc: any;
  let mockCorrectionsCol: any;
  beforeEach(() => {
    vi.clearAllMocks();
    mocks.verifyUser.mockResolvedValue({ status: 200, userData: { company_code: 'COMP-1', role: 'QA_MANAGER', uid: 'qa-1', user_name: 'Inspector' } });
    mocks.checkModuleEntitlement.mockResolvedValue({ allowed: true });
    mockCorrectionsCol = { orderBy: vi.fn().mockReturnThis(), get: vi.fn() };
    mockInspDoc = {
      id: 'INSP-101',
      get: vi.fn(),
      collection: vi.fn((name: string) => (name === 'corrections' ? mockCorrectionsCol : { get: vi.fn() })),
    };
    mocks.getAdminDb.mockReturnValue({
      collection: vi.fn().mockReturnValue({
        doc: vi.fn().mockReturnValue({
          collection: vi.fn((col: string) => (col === 'qms_inspection_results' ? { doc: vi.fn().mockReturnValue(mockInspDoc) } : { doc: vi.fn().mockReturnValue({ id: 'COA-001', set: vi.fn().mockResolvedValue(true) }) })),
        }),
      }),
      runTransaction: vi.fn(async (cb) => cb({
        get: vi.fn().mockResolvedValue({ exists: false, data: () => ({ current_seq: 1 }) }),
        set: vi.fn(),
        create: vi.fn(),
      })),
    });
  });

  it('rejects CoA issuance with 400 when inspection was corrected to FAIL in WORM corrections', async () => {
    mockInspDoc.get.mockResolvedValueOnce({ exists: true, data: () => ({ inspection_number: 'INSP-1', judgment: 'FAIL', item: { item_code: 'I1' }, lot: { lot_number: 'L1' } }) });
    mockCorrectionsCol.get.mockResolvedValueOnce({ empty: false, docs: [{ id: 'c1', data: () => ({ created_at: '2026-09-25T01:00:00Z', corrected_fields: { judgment: 'PASS' } }) }] });
    const res = await handleCoaPost(makeReq('http://localhost:3000/api/qms/coa', 'POST', { inspection_id: 'INSP-101', test_items: [{ item_name: '강도', specification: '>= 500', result: '480', judgment: 'FAIL' }] }));
    expect(res.status).toBe(400);
    expect((await res.json()).error).toContain('현재 판정: FAIL');
  });

  it('issues CoA with 201 when inspection has PASS judgment without negative corrections', async () => {
    mockInspDoc.get.mockResolvedValueOnce({ exists: true, data: () => ({ inspection_number: 'INSP-1', judgment: 'PASS', item: { item_code: 'I1' }, lot: { lot_number: 'L1' } }) });
    mockCorrectionsCol.get.mockResolvedValueOnce({ empty: true, docs: [] });
    const res = await handleCoaPost(makeReq('http://localhost:3000/api/qms/coa', 'POST', { inspection_id: 'INSP-101', test_items: [{ item_name: '경도', specification: '>= 60', result: '62', judgment: 'PASS' }] }));
    expect(res.status).toBe(201);
    expect((await res.json()).coa.final_judgment).toBe('PASS');
  });
});
