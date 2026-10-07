import { beforeEach, describe, expect, it, vi } from 'vitest';
import { NextRequest } from 'next/server';

const mocks = vi.hoisted(() => ({
  verifyUser: vi.fn(),
  getAdminDb: vi.fn(),
  logWORMEvent: vi.fn(),
}));

vi.mock('@/lib/api-auth', () => ({
  verifyUser: mocks.verifyUser,
}));
vi.mock('@/lib/firebase-admin', () => ({
  getAdminDb: mocks.getAdminDb,
}));
vi.mock('@/lib/audit/wormLogger', () => ({
  logWORMEvent: mocks.logWORMEvent,
}));

import { POST } from './route';

describe('POST /api/companies/approve-staff', () => {
  beforeEach(() => {
    vi.clearAllMocks();
  });

  it('rejects unauthorized requests without Bearer token', async () => {
    mocks.verifyUser.mockResolvedValue({ error: 'Unauthorized', status: 401 });

    const res = await POST(
      new NextRequest('http://localhost:3000/api/companies/approve-staff', {
        method: 'POST',
        body: JSON.stringify({ targetUid: 'staff-1' }),
      })
    );
    expect(res.status).toBe(401);
  });

  it('rejects users without master role or sufficient rank weight with 403', async () => {
    mocks.verifyUser.mockResolvedValue({
      uid: 'caller-1',
      userData: { role: 'staff', rank: '사원', company_code: 'COMP-A' },
      status: 200,
    });

    const res = await POST(
      new NextRequest('http://localhost:3000/api/companies/approve-staff', {
        method: 'POST',
        headers: { Authorization: 'Bearer valid-token' },
        body: JSON.stringify({ targetUid: 'staff-1' }),
      })
    );

    expect(res.status).toBe(403);
    const body = await res.json();
    expect(body.error).toContain('권한이 없습니다');
  });

  it('approves staff successfully when requested by master role of the same company', async () => {
    mocks.verifyUser.mockResolvedValue({
      uid: 'master-1',
      userData: { role: 'master', company_code: 'COMP-A' },
      status: 200,
    });

    const getTargetSnap = vi.fn().mockResolvedValue({
      exists: true,
      data: () => ({ role: 'staff', company_code: 'COMP-A', is_approved: false }),
    });

    const updateMock = vi.fn();
    const docMock = vi.fn(() => ({
      get: getTargetSnap,
      update: updateMock,
    }));

    mocks.getAdminDb.mockReturnValue({
      collection: vi.fn(() => ({ doc: docMock })),
    });

    mocks.logWORMEvent = vi.fn().mockResolvedValue({ success: true });

    const res = await POST(
      new NextRequest('http://localhost:3000/api/companies/approve-staff', {
        method: 'POST',
        headers: { Authorization: 'Bearer valid-token' },
        body: JSON.stringify({ targetUid: 'staff-1' }),
      })
    );

    expect(res.status).toBe(200);
    const body = await res.json();
    expect(body.success).toBe(true);
    expect(updateMock).toHaveBeenCalledWith(
      expect.objectContaining({ is_approved: true })
    );
  });
});
