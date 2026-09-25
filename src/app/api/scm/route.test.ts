import { beforeEach, describe, expect, it, vi } from 'vitest';
import { NextRequest } from 'next/server';

const mocks = vi.hoisted(() => ({
  verifyUser: vi.fn(),
  getAdminDb: vi.fn(),
  checkWritePermission: vi.fn(),
  handleScmAction: vi.fn(),
}));

vi.mock('@/lib/api-auth', () => ({ verifyUser: mocks.verifyUser }));
vi.mock('@/lib/firebase-admin', () => ({ getAdminDb: mocks.getAdminDb }));
vi.mock('@/utils/permissions', () => ({ checkWritePermission: mocks.checkWritePermission }));
vi.mock('@/services/scm/scm.service', () => ({ handleScmAction: mocks.handleScmAction }));

import { POST } from './route';

const makePostReq = (body: Record<string, any>) =>
  new NextRequest('http://localhost/api/scm', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify(body),
  });

describe('POST /api/scm - PROCESS_RETURN permission guard', () => {
  let mockDb: any;
  let runTransaction: any;

  beforeEach(() => {
    vi.clearAllMocks();
    runTransaction = vi.fn();
    mockDb = {
      collection: vi.fn(() => ({
        doc: vi.fn(() => ({
          collection: vi.fn(() => ({
            doc: vi.fn(() => ({
              get: vi.fn().mockResolvedValue({ exists: false }),
              set: vi.fn(),
            })),
          })),
        })),
      })),
      runTransaction,
    };
    mocks.getAdminDb.mockReturnValue(mockDb);
  });

  it('창고 권한 없는 직원의 PROCESS_RETURN(POST_RECEIPT) → 403 및 재고·Returns 쓰기 0건', async () => {
    mocks.verifyUser.mockResolvedValue({
      status: 200,
      uid: 'staff-user-1',
      userData: { company_code: 'COMP_A', role: 'staff', custom_permissions: {} },
    });
    mocks.checkWritePermission.mockResolvedValue(false);

    const req = makePostReq({
      action: 'PROCESS_RETURN',
      payload: { action: 'CREATE_POST_RECEIPT_RETURN', return_type: 'POST_RECEIPT', item_id: 'ITM-1', qty: 2 },
    });

    const res = await POST(req);
    expect(res.status).toBe(403);
    const json = await res.json();
    expect(json.error).toContain('canManageWarehouse');
    expect(mocks.handleScmAction).not.toHaveBeenCalled();
    expect(runTransaction).not.toHaveBeenCalled();
  });

  it('master 권한 사용자 PROCESS_RETURN 호출 시 권한 통과 및 handleScmAction 실행', async () => {
    mocks.verifyUser.mockResolvedValue({
      status: 200,
      uid: 'master-user-1',
      userData: { company_code: 'COMP_A', role: 'master' },
    });
    mocks.handleScmAction.mockResolvedValue(
      new Response(JSON.stringify({ success: true }), { status: 200 })
    );

    const req = makePostReq({
      action: 'PROCESS_RETURN',
      payload: { action: 'CREATE_POST_RECEIPT_RETURN', return_type: 'POST_RECEIPT', item_id: 'ITM-1', qty: 2 },
    });

    const res = await POST(req);
    expect(res.status).toBe(200);
    expect(mocks.handleScmAction).toHaveBeenCalled();
  });
});
