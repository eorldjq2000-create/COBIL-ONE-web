import { beforeEach, describe, expect, it, vi } from 'vitest';
import { NextRequest } from 'next/server';

const mocks = vi.hoisted(() => ({
  verifyUser: vi.fn(),
  canManageHrServer: vi.fn(),
  getAdminDb: vi.fn(),
}));

vi.mock('@/lib/api-auth', () => ({
  verifyUser: mocks.verifyUser,
}));
vi.mock('@/utils/permissions/serverPermissions', () => ({
  canManageHrServer: mocks.canManageHrServer,
  canViewHrServer: mocks.canManageHrServer,
}));
vi.mock('@/lib/firebase-admin', () => ({
  getAdminDb: mocks.getAdminDb,
}));

import { GET } from './route';

describe('GET /api/hr/staff-invites', () => {
  beforeEach(() => {
    vi.clearAllMocks();
  });

  it('rejects unauthorized user with 401', async () => {
    mocks.verifyUser.mockResolvedValue({ error: 'Unauthorized', status: 401 });
    const res = await GET(new NextRequest('http://localhost:3000/api/hr/staff-invites'));
    expect(res.status).toBe(401);
  });

  it('rejects user without HR management permission with 403', async () => {
    mocks.verifyUser.mockResolvedValue({
      uid: 'user-no-hr',
      userData: { role: 'staff', company_code: 'COMP-A' },
    });
    mocks.canManageHrServer.mockReturnValue(false);

    const res = await GET(new NextRequest('http://localhost:3000/api/hr/staff-invites'));
    expect(res.status).toBe(403);
    const body = await res.json();
    expect(body.code).toBe('FORBIDDEN');
  });

  it('returns invite list with calculated EXPIRED status and never returns code_hash', async () => {
    mocks.verifyUser.mockResolvedValue({
      uid: 'hr-user',
      userData: { role: 'admin', company_code: 'COMP-A' },
    });
    mocks.canManageHrServer.mockReturnValue(true);

    const futureDate = new Date(Date.now() + 1000 * 60 * 60 * 24 * 5);
    const pastDate = new Date(Date.now() - 1000 * 60 * 60 * 24);

    mocks.getAdminDb.mockReturnValue({
      collection: vi.fn(() => ({
        doc: vi.fn(() => ({
          collection: vi.fn(() => ({
            orderBy: vi.fn(() => ({
              get: vi.fn().mockResolvedValue({
                docs: [
                  {
                    id: 'inv-active',
                    data: () => ({
                      name: '홍길동',
                      rank: '대리',
                      department: '개발',
                      branch: '강남본점',
                      status: 'PENDING',
                      code_hash: 'secret_hash_value_12345',
                      expires_at: { toDate: () => futureDate },
                      created_at: { toDate: () => new Date() },
                    }),
                  },
                  {
                    id: 'inv-expired',
                    data: () => ({
                      name: '김만료',
                      rank: '사원',
                      status: 'PENDING',
                      code_hash: 'secret_hash_value_67890',
                      expires_at: { toDate: () => pastDate },
                      created_at: { toDate: () => pastDate },
                    }),
                  },
                ],
              }),
            })),
          })),
        })),
      })),
    });

    const res = await GET(new NextRequest('http://localhost:3000/api/hr/staff-invites'));
    expect(res.status).toBe(200);
    const body = await res.json();
    expect(body.items).toHaveLength(2);

    // inv-active should be PENDING
    expect(body.items[0].inviteId).toBe('inv-active');
    expect(body.items[0].status).toBe('PENDING');
    expect(body.items[0].name).toBe('홍길동');
    expect(body.items[0].branch).toBe('강남본점');
    expect(body.items[0]).not.toHaveProperty('code_hash');

    // inv-expired should be dynamically calculated as EXPIRED
    expect(body.items[1].inviteId).toBe('inv-expired');
    expect(body.items[1].status).toBe('EXPIRED');
    expect(body.items[1]).not.toHaveProperty('code_hash');

    // Cache-Control header check
    expect(res.headers.get('Cache-Control')).toBe('no-store, private');
  });
});
