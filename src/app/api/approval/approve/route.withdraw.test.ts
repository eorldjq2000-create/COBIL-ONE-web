import { beforeEach, describe, expect, it, vi } from 'vitest';
import { NextRequest } from 'next/server';

const mocks = vi.hoisted(() => ({
  verifyUser: vi.fn(),
  withdrawApprovalRequest: vi.fn(),
  resubmitApprovalRequest: vi.fn(),
}));

vi.mock('@/lib/api-auth', () => ({ verifyUser: mocks.verifyUser }));
vi.mock('@/services/approval.service', () => ({
  approvalService: {
    createRequest: vi.fn(),
    processRequest: vi.fn(),
  },
}));
vi.mock('@/services/approval/approvalWithdraw', () => ({
  withdrawApprovalRequest: mocks.withdrawApprovalRequest,
  resubmitApprovalRequest: mocks.resubmitApprovalRequest,
}));

import { POST } from './route';

describe('POST /api/approval/approve - WITHDRAW & RESUBMIT', () => {
  beforeEach(() => {
    vi.clearAllMocks();
    process.env.NEXT_PUBLIC_SITE_URL = 'http://localhost:3000';
  });

  it('기안자 회수 성공 시 200 반환', async () => {
    mocks.verifyUser.mockResolvedValue({
      status: 200,
      uid: 'drafter-uid',
      userData: { company_code: 'COMP-A' },
    });
    mocks.withdrawApprovalRequest.mockResolvedValue({
      success: true,
      status: 'WITHDRAWN',
    });

    const req = new NextRequest('http://localhost:3000/api/approval/approve', {
      method: 'POST',
      headers: { origin: 'http://localhost:3000' },
      body: JSON.stringify({
        action: 'WITHDRAW',
        collectionName: 'Approvals',
        approvalId: 'appr-123',
      }),
    });

    const res = await POST(req);
    expect(res.status).toBe(200);
    const body = await res.json();
    expect(body.success).toBe(true);
    expect(body.status).toBe('WITHDRAWN');
  });

  it('다른 사람 회수 시 403 반환', async () => {
    mocks.verifyUser.mockResolvedValue({
      status: 200,
      uid: 'other-uid',
      userData: { company_code: 'COMP-A' },
    });
    const err: any = new Error('기안자 본인만 결재를 회수할 수 있습니다.');
    err.status = 403;
    err.code = 403;
    mocks.withdrawApprovalRequest.mockRejectedValue(err);

    const req = new NextRequest('http://localhost:3000/api/approval/approve', {
      method: 'POST',
      headers: { origin: 'http://localhost:3000' },
      body: JSON.stringify({
        action: 'WITHDRAW',
        collectionName: 'Approvals',
        approvalId: 'appr-123',
      }),
    });

    const res = await POST(req);
    expect(res.status).toBe(403);
  });

  it('이미 결재 진행 중 회수 시 409 반환', async () => {
    mocks.verifyUser.mockResolvedValue({
      status: 200,
      uid: 'drafter-uid',
      userData: { company_code: 'COMP-A' },
    });
    const err: any = new Error('이미 결재가 진행 중이거나 처리 완료되어 회수할 수 없습니다.');
    err.status = 409;
    err.code = 'ALREADY_IN_REVIEW';
    mocks.withdrawApprovalRequest.mockRejectedValue(err);

    const req = new NextRequest('http://localhost:3000/api/approval/approve', {
      method: 'POST',
      headers: { origin: 'http://localhost:3000' },
      body: JSON.stringify({
        action: 'WITHDRAW',
        collectionName: 'Approvals',
        approvalId: 'appr-123',
      }),
    });

    const res = await POST(req);
    expect(res.status).toBe(409);
    const body = await res.json();
    expect(body.code).toBe('ALREADY_IN_REVIEW');
  });

  it('반려 후 재상신 성공 시 200 반환', async () => {
    mocks.verifyUser.mockResolvedValue({
      status: 200,
      uid: 'drafter-uid',
      userData: { company_code: 'COMP-A' },
    });
    mocks.resubmitApprovalRequest.mockResolvedValue({
      success: true,
      status: 'PENDING',
    });

    const req = new NextRequest('http://localhost:3000/api/approval/approve', {
      method: 'POST',
      headers: { origin: 'http://localhost:3000' },
      body: JSON.stringify({
        action: 'RESUBMIT',
        collectionName: 'Approvals',
        approvalId: 'appr-123',
        updates: { title: '새 제목' },
      }),
    });

    const res = await POST(req);
    expect(res.status).toBe(200);
    const body = await res.json();
    expect(body.success).toBe(true);
    expect(body.status).toBe('PENDING');
  });

  it('approvalId 누락 시 400 반환', async () => {
    mocks.verifyUser.mockResolvedValue({
      status: 200,
      uid: 'drafter-uid',
      userData: { company_code: 'COMP-A' },
    });

    const req = new NextRequest('http://localhost:3000/api/approval/approve', {
      method: 'POST',
      headers: { origin: 'http://localhost:3000' },
      body: JSON.stringify({
        action: 'WITHDRAW',
      }),
    });

    const res = await POST(req);
    expect(res.status).toBe(400);
  });
});
