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

import { POST as executePost } from './[id]/execute/route';
import { setupInspectionMocks } from '@/lib/qms/inspections.qms.testHelpers';

const makeReq = (url: string, method: string, body?: unknown, headers?: Record<string, string>) =>
  new NextRequest(url, {
    method,
    headers: { 'content-type': 'application/json', ...(headers || {}) },
    body: body ? JSON.stringify(body) : undefined,
  });

describe('QMS Inspections API Routes', () => {
  let mockTx: any;

  beforeEach(() => {
    vi.clearAllMocks();
    ({ mockTx } = setupInspectionMocks(mocks));
  });

  it('executes pending inspection with PASS judgment and releases LOT', async () => {
    const activeSpec = {
      id: 'SPEC-1',
      item_key: 'MAT-01',
      inspection_type: 'INCOMING',
      active: true,
      aql_level: 'II',
      aql_value: 2.5,
      items: [{ item_no: 1, name: '치수', type: 'NUMERIC', lower: 10, upper: 20 }],
    };
    const pendingInsp = {
      id: 'INSP-01',
      status: 'PENDING_INSPECTION',
      inspection_type: 'INCOMING',
      spec_id: 'SPEC-1',
      lot_id: 'LOT-1',
      lot_size: 100,
      item: { sku_code: 'MAT-01' },
    };
    const lotDoc = {
      id: 'LOT-1',
      status: 'PENDING_INSPECTION',
      quantity: 100,
    };

    mockTx.get.mockImplementation(async (ref: any) => {
      const path = String(ref?.path || '');
      const id = String(ref?.id || '');
      if (path.includes('qms_specs') || id === 'SPEC-1') return { exists: true, id: 'SPEC-1', data: () => activeSpec };
      if (path.includes('Lots') || id === 'LOT-1') return { exists: true, id: 'LOT-1', data: () => lotDoc };
      return { exists: true, id: 'INSP-01', data: () => pendingInsp };
    });

    const req = makeReq('http://localhost/api/qms/inspections/INSP-01/execute', 'POST', {
      spec_id: 'SPEC-1',
      samples: Array.from({ length: 20 }, () => ({
        '1': 15,
      })),
    });

    const res = await executePost(req, { params: Promise.resolve({ id: 'INSP-01' }) });
    const body = await res.json();
    expect(body.error).toBeUndefined();
    expect(res.status).toBe(200);
    expect(body.judgment).toBe('PASS');
    expect(body.status).toBe('COMPLETED');
    expect(mockTx.update).toHaveBeenCalled();
  });
});
