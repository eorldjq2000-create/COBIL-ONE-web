import { beforeEach, describe, expect, it, vi } from 'vitest';
import { NextRequest } from 'next/server';

const mocks = vi.hoisted(() => ({
  verifyUser: vi.fn(),
  getAdminDb: vi.fn(),
  checkViewPermission: vi.fn(),
  checkWritePermission: vi.fn(),
}));

vi.mock('@/lib/api-auth', () => ({ verifyUser: mocks.verifyUser }));
vi.mock('@/lib/firebase-admin', () => ({ getAdminDb: mocks.getAdminDb }));
vi.mock('@/utils/permissions/serverPermissions', () => ({
  checkViewPermission: mocks.checkViewPermission,
  checkWritePermission: mocks.checkWritePermission,
}));

import { GET, POST, PATCH } from './route';
import { setupInspectionMocks } from '@/lib/qms/inspections.qms.testHelpers';

const makeReq = (url: string, method: string, body?: unknown, headers?: Record<string, string>) =>
  new NextRequest(url, {
    method,
    headers: { 'content-type': 'application/json', ...(headers || {}) },
    body: body ? JSON.stringify(body) : undefined,
  });

describe('QMS Inspections API Routes', () => {
  let mockTx: any;
  let mockInspDoc: any;
  let mockSpecsColl: any;

  beforeEach(() => {
    vi.clearAllMocks();
    ({ mockTx, mockInspDoc, mockSpecsColl } = setupInspectionMocks(mocks));
  });

  it('rejects invalid defect_count > sample_size on legacy POST', async () => {
    const req = makeReq('http://localhost/api/qms/inspections', 'POST', {
      inspection_type: 'INCOMING',
      item_code: 'MAT-01',
      lot_size: 100,
      sample_size: 10,
      defect_count: 15,
    });
    const res = await POST(req);
    expect(res.status).toBe(400);
    const body = await res.json();
    expect(body.error).toContain('초과할 수 없습니다');
  });

  it('rejects legacy inspection with 409 SPEC_REQUIRED if active spec exists', async () => {
    mockSpecsColl.get.mockResolvedValueOnce({
      empty: false,
      docs: [{ id: 'SPEC-1', data: () => ({ active: true, inspection_type: 'INCOMING' }) }],
    });
    const req = makeReq('http://localhost/api/qms/inspections', 'POST', {
      inspection_type: 'INCOMING',
      item_code: 'MAT-01',
      lot_size: 100,
      sample_size: 50,
      defect_count: 0,
    });
    const res = await POST(req);
    expect(res.status).toBe(409);
    const body = await res.json();
    expect(body.code).toBe('SPEC_REQUIRED');
  });

  it('rejects idempotency conflict when payload changes for same key', async () => {
    mockInspDoc.get.mockResolvedValueOnce({
      exists: true,
      data: () => ({
        request_hash: 'different-hash',
        inspection_id: 'INSP-OLD',
      }),
    });

    const req = makeReq('http://localhost/api/qms/inspections', 'POST', {
      inspection_type: 'INCOMING',
      item_code: 'MAT-01',
      lot_size: 100,
      sample_size: 10,
      defect_count: 0,
    }, { 'idempotency-key': 'IDEMP-12345678' });

    const res = await POST(req);
    expect(res.status).toBe(409);
    const body = await res.json();
    expect(body.code).toBe('IDEMPOTENCY_CONFLICT');
  });

  it('rejects PATCH with forbidden correction fields', async () => {
    const req = makeReq('http://localhost/api/qms/inspections', 'PATCH', {
      inspectionId: 'INSP-1',
      reason: '수정 사유 입력',
      corrections: { judgment: 'PASS' },
    });
    const res = await PATCH(req);
    expect(res.status).toBe(400);
    const body = await res.json();
    expect(body.code).toBe('FORBIDDEN_CORRECTION_FIELD');
  });
});
