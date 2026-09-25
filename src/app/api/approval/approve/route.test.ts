import { beforeEach, describe, expect, it, vi } from 'vitest';
import { NextRequest } from 'next/server';

const mocks = vi.hoisted(() => ({
  verifyUser: vi.fn(),
  createRequest: vi.fn(),
  processRequest: vi.fn(),
}));

vi.mock('@/lib/api-auth', () => ({ verifyUser: mocks.verifyUser }));
vi.mock('@/services/approval.service', () => ({
  approvalService: {
    createRequest: mocks.createRequest,
    processRequest: mocks.processRequest,
  },
}));

import { POST } from './route';

describe('POST /api/approval/approve', () => {
  beforeEach(() => {
    vi.clearAllMocks();
    process.env.NEXT_PUBLIC_SITE_URL = 'http://localhost:3000';
  });

  it('rejects unauthenticated requests with 401', async () => {
    mocks.verifyUser.mockResolvedValue({ status: 401, error: 'Unauthorized' });

    const res = await POST(
      new NextRequest('http://localhost:3000/api/approval/approve', {
        method: 'POST',
        body: JSON.stringify({ approvalId: 'appr-1' }),
      })
    );
    expect(res.status).toBe(401);
  });

  it('creates an approval request when action is CREATE', async () => {
    mocks.verifyUser.mockResolvedValue({
      status: 200,
      uid: 'user-1',
      userData: { company_code: 'COMP-A' },
    });

    mocks.createRequest.mockResolvedValue({ approvalId: 'appr-new-123' });

    const res = await POST(
      new NextRequest('http://localhost:3000/api/approval/approve', {
        method: 'POST',
        body: JSON.stringify({
          action: 'CREATE',
          payload: { title: 'Expense Request', amount: 500000 },
        }),
      })
    );

    expect(res.status).toBe(200);
    const body = await res.json();
    expect(body.success).toBe(true);
    expect(body.approvalId).toBe('appr-new-123');
  });

  it('processes an approval request (APPROVE)', async () => {
    mocks.verifyUser.mockResolvedValue({
      status: 200,
      uid: 'user-1',
      userData: { company_code: 'COMP-A' },
    });

    mocks.processRequest.mockResolvedValue({ status: 'APPROVED', isFinal: true });

    const res = await POST(
      new NextRequest('http://localhost:3000/api/approval/approve', {
        method: 'POST',
        body: JSON.stringify({
          approvalId: 'appr-123',
          approvalAction: 'APPROVED',
          comment: 'Approved by Manager',
        }),
      })
    );

    expect(res.status).toBe(200);
    const body = await res.json();
    expect(body.success).toBe(true);
    expect(body.status).toBe('APPROVED');
    expect(mocks.processRequest).toHaveBeenCalledWith(
      'COMP-A',
      'Approvals',
      'appr-123',
      'user-1',
      'APPROVED',
      'Approved by Manager',
      undefined,
      undefined,
      undefined
    );
  });

  it('processes an approval request with signatureDataUrl', async () => {
    mocks.verifyUser.mockResolvedValue({
      status: 200,
      uid: 'user-1',
      userData: { company_code: 'COMP-A' },
    });

    mocks.processRequest.mockResolvedValue({ status: 'APPROVED', isFinal: true });

    const res = await POST(
      new NextRequest('http://localhost:3000/api/approval/approve', {
        method: 'POST',
        body: JSON.stringify({
          approvalId: 'appr-123',
          approvalAction: 'APPROVED',
          comment: 'Approved with signature',
          signatureDataUrl: 'data:image/png;base64,sample-signature',
        }),
      })
    );

    expect(res.status).toBe(200);
    const body = await res.json();
    expect(body.success).toBe(true);
    expect(mocks.processRequest).toHaveBeenCalledWith(
      'COMP-A',
      'Approvals',
      'appr-123',
      'user-1',
      'APPROVED',
      'Approved with signature',
      undefined,
      undefined,
      'data:image/png;base64,sample-signature'
    );
  });

  it('rejects unallowed collectionName Expenses with 400', async () => {
    mocks.verifyUser.mockResolvedValue({
      status: 200,
      uid: 'user-1',
      userData: { company_code: 'COMP-A' },
    });

    const res = await POST(
      new NextRequest('http://localhost:3000/api/approval/approve', {
        method: 'POST',
        body: JSON.stringify({
          approvalId: 'appr-123',
          collectionName: 'Expenses',
        }),
      })
    );

    expect(res.status).toBe(400);
    const body = await res.json();
    expect(body.error).toContain('허용되지 않은 결재 대상 컬렉션');
    expect(mocks.processRequest).not.toHaveBeenCalled();
  });

  it('returns 403 when processRequest throws 403 forbidden error', async () => {
    mocks.verifyUser.mockResolvedValue({
      status: 200,
      uid: 'user-1',
      userData: { company_code: 'COMP-A' },
    });

    const forbiddenErr: any = new Error('기안자 본인은 결재를 승인할 수 없습니다.');
    forbiddenErr.status = 403;
    mocks.processRequest.mockRejectedValue(forbiddenErr);

    const res = await POST(new NextRequest('http://localhost:3000/api/approval/approve', {
      method: 'POST', body: JSON.stringify({ approvalId: 'appr-123', collectionName: 'Approvals' }),
    }));
    expect(res.status).toBe(403);
    const body = await res.json();
    expect(body.error).toContain('기안자 본인은 결재를 승인할 수 없습니다.');
  });

  it('게이트가 BUDGET_BLOCKED 를 던지면 응답 409·code·budget_check 포함', async () => {
    mocks.verifyUser.mockResolvedValue({ status: 200, uid: 'user-1', userData: { company_code: 'COMP-A' } });
    const budgetErr: any = new Error('예산 차단: 영업부 계정 한도 초과');
    budgetErr.code = 'BUDGET_BLOCKED';
    budgetErr.budget_check = { level: 'BLOCK', projected_pct: 120 };
    mocks.createRequest.mockRejectedValue(budgetErr);

    const res = await POST(new NextRequest('http://localhost:3000/api/approval/approve', {
      method: 'POST', body: JSON.stringify({ action: 'CREATE', payload: { title: '초과 지출' } }),
    }));

    expect(res.status).toBe(409);
    const body = await res.json();
    expect(body.code).toBe('BUDGET_BLOCKED');
    expect(body.budget_check).toEqual({ level: 'BLOCK', projected_pct: 120 });
  });
});
