import { describe, it, expect, vi, beforeEach } from 'vitest';
import { NextRequest } from 'next/server';

const mocks = vi.hoisted(() => ({
  verifyUser: vi.fn(),
  createRequest: vi.fn(),
  processRequest: vi.fn(),
}));

vi.mock('@/lib/api-auth', () => ({
  verifyUser: mocks.verifyUser,
}));

vi.mock('@/lib/security/originGuard', () => ({
  isAllowedOrigin: () => true,
}));

vi.mock('@/services/approval.service', () => ({
  approvalService: {
    createRequest: mocks.createRequest,
    processRequest: mocks.processRequest,
  },
}));

import { POST } from './route';

describe('POST /api/approval/approve - Error Leak Guard', () => {
  beforeEach(() => {
    vi.clearAllMocks();
    process.env.NEXT_PUBLIC_SITE_URL = 'http://localhost:3000';
    mocks.verifyUser.mockResolvedValue({
      status: 200,
      uid: 'user-123',
      userData: { company_code: 'COMP-123' },
    });
  });

  it('masks internal server error details in 500 response and returns Korean fallback', async () => {
    mocks.processRequest.mockRejectedValue(
      new Error('INTERNAL_DETAIL_7f3a')
    );

    const req = new NextRequest('http://localhost:3000/api/approval/approve', {
      method: 'POST',
      headers: {
        origin: 'http://localhost:3000',
        'content-type': 'application/json',
      },
      body: JSON.stringify({
        action: 'PROCESS',
        approvalId: 'appr-leak-1',
        collectionName: 'Approvals',
      }),
    });

    const res = await POST(req);
    expect(res.status).toBe(500);

    const rawText = await res.text();
    expect(rawText).not.toContain('INTERNAL_DETAIL_7f3a');

    const data = JSON.parse(rawText);
    expect(data.error).toBe('결재 처리 중 서버 오류가 발생했습니다. 잠시 후 다시 시도해 주세요.');
  });
});
