import { beforeEach, describe, expect, it, vi } from 'vitest';
import { NextRequest } from 'next/server';

const mocks = vi.hoisted(() => ({
  verifyUser: vi.fn(),
  createRequest: vi.fn(),
  processRequest: vi.fn(),
  withdraw: vi.fn(),
  resubmit: vi.fn(),
}));

vi.mock('@/lib/api-auth', () => ({ verifyUser: mocks.verifyUser }));
vi.mock('@/services/approval.service', () => ({
  approvalService: { createRequest: mocks.createRequest, processRequest: mocks.processRequest },
}));
vi.mock('@/services/approval/approvalWithdraw', () => ({
  withdrawApprovalRequest: mocks.withdraw,
  resubmitApprovalRequest: mocks.resubmit,
}));

import { POST } from './route';

const post = (body: unknown) => POST(new NextRequest('http://localhost:3000/api/approval/approve', {
  method: 'POST', body: JSON.stringify(body),
}));

describe('PGR166 옛 결재 휴가는 PG 로 옮겨 410', () => {
  beforeEach(() => {
    vi.clearAllMocks();
    process.env.NEXT_PUBLIC_SITE_URL = 'http://localhost:3000';
    mocks.verifyUser.mockResolvedValue({ status: 200, uid: 'user-1', userData: { company_code: 'COMP-A' } });
  });

  it('휴가신청서 CREATE 는 410 LEAVE_MOVED_TO_PG, 서비스 호출 0회', async () => {
    const res = await post({ action: 'CREATE', payload: { doc_type: '휴가신청서', type: 'ANNUAL_DAY', start_date: '2026-12-01' } });
    expect(res.status).toBe(410);
    const body = await res.json();
    expect(body.code).toBe('LEAVE_MOVED_TO_PG');
    expect(body.moved_to).toBe('/api/v2/hr/me/leave-requests');
    expect(mocks.createRequest).not.toHaveBeenCalled();
  });

  it.each(['PROCESS', 'RESERVE', 'WITHDRAW', 'RESUBMIT'])('LeaveRequests 의 %s 는 410, 처리·회수·재상신 0회', async (action) => {
    const res = await post({ action, collectionName: 'LeaveRequests', approvalId: 'leave-1', approvalAction: 'APPROVED', updates: {} });
    expect(res.status).toBe(410);
    expect((await res.json()).code).toBe('LEAVE_MOVED_TO_PG');
    expect(mocks.processRequest).not.toHaveBeenCalled();
    expect(mocks.withdraw).not.toHaveBeenCalled();
    expect(mocks.resubmit).not.toHaveBeenCalled();
  });

  it('미인증이면 410 보다 401 이 먼저', async () => {
    mocks.verifyUser.mockResolvedValue({ status: 401, error: 'Unauthorized' });
    const res = await post({ action: 'CREATE', payload: { doc_type: '휴가신청서' } });
    expect(res.status).toBe(401);
    expect(mocks.createRequest).not.toHaveBeenCalled();
  });

  it('휴가 아닌 CREATE·Approvals 처리는 그대로 서비스로 간다(회귀 없음)', async () => {
    mocks.createRequest.mockResolvedValue({ id: 'appr-1' });
    mocks.processRequest.mockResolvedValue({ status: 'APPROVED' });
    expect((await post({ action: 'CREATE', payload: { doc_type: '기안서', title: '기안' } })).status).toBe(200);
    expect(mocks.createRequest).toHaveBeenCalledTimes(1);
    expect((await post({ collectionName: 'Approvals', approvalId: 'appr-1', approvalAction: 'APPROVED' })).status).toBe(200);
    expect(mocks.processRequest).toHaveBeenCalledTimes(1);
  });
});
