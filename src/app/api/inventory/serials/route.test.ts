import { beforeEach, describe, expect, it, vi } from 'vitest';
import { NextRequest } from 'next/server';

const mocks = vi.hoisted(() => ({
  verifyUser: vi.fn(),
  checkWritePermission: vi.fn(),
  readBranchSwitch: vi.fn(),
  branchScope: vi.fn(),
  db: {
    collection: vi.fn(),
  },
}));

vi.mock('@/lib/api-auth', () => ({ verifyUser: mocks.verifyUser }));
vi.mock('@/utils/permissions', () => ({ checkWritePermission: mocks.checkWritePermission }));
vi.mock('@/lib/branch/serverScope', () => ({ readBranchSwitch: mocks.readBranchSwitch }));
vi.mock('@/lib/branch/branchScope', () => ({ branchScope: mocks.branchScope }));
vi.mock('@/lib/firebaseAdmin', () => ({ db: mocks.db }));

import { GET } from './route';

describe('GET /api/inventory/serials', () => {
  const serialDocs = [
    { id: 'item1__SN001', data: () => ({ item_id: 'item1', serial: 'SN001', status: 'IN', warehouse_id: 'WH1' }) },
    { id: 'item1__SN002', data: () => ({ item_id: 'item1', serial: 'SN002', status: 'SHIPPED', client_name: '한빛상사' }) },
    { id: 'item2__SN003', data: () => ({ item_id: 'item2', serial: 'SN003', status: 'RETURNED' }) },
  ];

  beforeEach(() => {
    vi.clearAllMocks();
    mocks.verifyUser.mockResolvedValue({
      status: 200,
      userData: { company_code: 'COMP_A', role: 'admin', branch: 'WH1' },
      uid: 'user1',
    });
    mocks.checkWritePermission.mockResolvedValue(true);
    mocks.readBranchSwitch.mockResolvedValue(false);
    mocks.branchScope.mockReturnValue('ALL');

    const mockQuery = {
      where: vi.fn().mockReturnThis(),
      limit: vi.fn().mockReturnThis(),
      get: vi.fn().mockResolvedValue({ docs: serialDocs }),
    };

    mocks.db.collection.mockReturnValue({
      doc: vi.fn().mockReturnValue({
        collection: vi.fn().mockReturnValue(mockQuery),
      }),
    });
  });

  it('인증되지 않은 사용자는 401을 반환한다', async () => {
    mocks.verifyUser.mockResolvedValueOnce({ error: 'Unauthorized' });
    const res = await GET(new NextRequest('http://localhost:3000/api/inventory/serials'));
    expect(res.status).toBe(401);
  });

  it('시리얼 목록을 정상 조회한다', async () => {
    const res = await GET(new NextRequest('http://localhost:3000/api/inventory/serials'));
    expect(res.status).toBe(200);
    const body = await res.json();
    expect(body.success).toBe(true);
    expect(body.serials).toHaveLength(3);
  });

  it('q 검색어로 필터링된다', async () => {
    const res = await GET(new NextRequest('http://localhost:3000/api/inventory/serials?q=SN001'));
    expect(res.status).toBe(200);
    const body = await res.json();
    expect(body.serials).toHaveLength(1);
    expect(body.serials[0].serial).toBe('SN001');
  });
});
