import { describe, it, expect, vi, beforeEach } from 'vitest';
import { NextRequest } from 'next/server';

const m = vi.hoisted(() => ({
  verifyUser: vi.fn(),
  checkView: vi.fn(),
  checkWrite: vi.fn(),
  terminateContract: vi.fn(),
}));

vi.mock('@/lib/api-auth', () => ({ verifyUser: m.verifyUser }));
vi.mock('@/utils/permissions', () => ({ checkWritePermission: m.checkWrite }));
vi.mock('@/utils/permissions/serverPermissions', () => ({ checkViewPermission: m.checkView }));
vi.mock('@/services/sales/salesContractTerminate', () => ({
  terminateContract: m.terminateContract,
}));
vi.mock('@/lib/firebase-admin', () => ({
  getAdminDb: () => ({
    collection: () => ({
      doc: () => ({
        get: vi.fn(async () => ({ exists: true, data: () => ({ role: 'staff' }) })),
      }),
    }),
  }),
}));

import { POST } from './route';

describe('POST /api/sales/contracts/[id]/terminate — 해지 라우트 헤더·권한·위임', () => {
  const postReq = (idempKey?: string, body?: unknown) => {
    const headers: Record<string, string> = { 'Content-Type': 'application/json' };
    if (idempKey) headers['Idempotency-Key'] = idempKey;
    return new NextRequest('http://x/api/sales/contracts/SC1/terminate', {
      method: 'POST',
      headers,
      body: JSON.stringify(body ?? { terminated_on: '2026-10-20', reason: '합의 해지' }),
    });
  };

  beforeEach(() => {
    vi.clearAllMocks();
    m.verifyUser.mockResolvedValue({
      status: 200,
      uid: 'u1',
      userData: { company_code: 'CC1', role: 'staff' },
    });
    m.checkView.mockResolvedValue(true);
    m.checkWrite.mockResolvedValue(true);
    m.terminateContract.mockResolvedValue({
      contract_id: 'SC1',
      terminated_on: '2026-10-20',
      lines: [{ line_no: 1, action: 'SHORTEN' }],
    });
  });

  it('Idempotency-Key 없음 400 IDEMPOTENCY_KEY_REQUIRED', async () => {
    const res = await POST(postReq(), { params: Promise.resolve({ id: 'SC1' }) });
    expect(res.status).toBe(400);
    const data = await res.json();
    expect(data.code).toBe('IDEMPOTENCY_KEY_REQUIRED');
    expect(m.terminateContract).not.toHaveBeenCalled();
  });

  it('조회 권한만 있으면 403 CONTRACT_FORBIDDEN', async () => {
    m.checkWrite.mockResolvedValue(false);
    const res = await POST(postReq('VALID_KEY_123'), { params: Promise.resolve({ id: 'SC1' }) });
    expect(res.status).toBe(403);
    const data = await res.json();
    expect(data.code).toBe('CONTRACT_FORBIDDEN');
    expect(m.terminateContract).not.toHaveBeenCalled();
  });

  it('잘못된 id 형식 404 CONTRACT_NOT_FOUND', async () => {
    const res = await POST(postReq('VALID_KEY_123'), { params: Promise.resolve({ id: 'invalid/id!' }) });
    expect(res.status).toBe(404);
    const data = await res.json();
    expect(data.code).toBe('CONTRACT_NOT_FOUND');
    expect(m.terminateContract).not.toHaveBeenCalled();
  });

  it('정상 호출 시 200 OK 및 terminateContract 결과 반환', async () => {
    const res = await POST(postReq('VALID_KEY_123'), { params: Promise.resolve({ id: 'SC1' }) });
    expect(res.status).toBe(200);
    const data = await res.json();
    expect(data.contract_id).toBe('SC1');
    expect(data.terminated_on).toBe('2026-10-20');
    expect(m.terminateContract).toHaveBeenCalledWith(
      expect.anything(),
      expect.objectContaining({ uid: 'u1', company_code: 'CC1' }),
      'SC1',
      { terminated_on: '2026-10-20', reason: '합의 해지' },
      'VALID_KEY_123',
      expect.any(String)
    );
  });
});
