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

import { POST as handleCoaPost } from './coa/route';

const makeReq = (url: string, method: string, body: any) =>
  new NextRequest(url, { method, body: JSON.stringify(body) });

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
