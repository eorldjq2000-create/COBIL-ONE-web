import { beforeEach, describe, expect, it, vi } from 'vitest';
import { NextRequest } from 'next/server';

const mocks = vi.hoisted(() => ({
  verifyFirebaseIdToken: vi.fn(),
  getAdminDb: vi.fn(),
}));

vi.mock('@/lib/verify-firebase-token', () => ({
  verifyFirebaseIdToken: mocks.verifyFirebaseIdToken,
}));
vi.mock('@/lib/firebase-admin', () => ({
  getAdminDb: mocks.getAdminDb,
}));

import { POST } from './route';

describe('POST /api/companies/approve-staff', () => {
  beforeEach(() => {
    vi.clearAllMocks();
  });

  it('rejects unauthorized requests without Bearer token', async () => {
    const res = await POST(
      new NextRequest('http://localhost:3000/api/companies/approve-staff', {
        method: 'POST',
        body: JSON.stringify({ targetUid: 'staff-1' }),
      })
    );
    expect(res.status).toBe(401);
  });

  it('rejects users without master role or sufficient rank weight with 403', async () => {
    mocks.verifyFirebaseIdToken.mockResolvedValue({ uid: 'caller-1' });

    const getCallerSnap = vi.fn().mockResolvedValue({
      exists: true,
      data: () => ({ role: 'staff', rank: '사원', company_code: 'COMP-A' }),
    });

    mocks.getAdminDb.mockReturnValue({
      collection: vi.fn(() => ({
        doc: vi.fn(() => ({ get: getCallerSnap })),
      })),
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
    mocks.verifyFirebaseIdToken.mockResolvedValue({ uid: 'master-1' });

    const getCallerSnap = vi.fn().mockResolvedValue({
      exists: true,
      data: () => ({ role: 'master', company_code: 'COMP-A' }),
    });

    const getTargetSnap = vi.fn().mockResolvedValue({
      exists: true,
      data: () => ({ role: 'staff', company_code: 'COMP-A', is_approved: false }),
    });

    const updateMock = vi.fn();
    const docMock = vi.fn((uid: string) => {
      if (uid === 'master-1') return { get: getCallerSnap };
      return { get: getTargetSnap, update: updateMock };
    });

    mocks.getAdminDb.mockReturnValue({
      collection: vi.fn(() => ({ doc: docMock })),
    });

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
