/** @vitest-environment jsdom */
import { describe, expect, it, vi, beforeEach } from 'vitest';
import { setAuthProviderForTest } from '@/lib/v2/auth';
import { fakeAuth } from '@/lib/v2/__tests__/fixtures';
import { processApprovalDocAction } from '@/hooks/approval-dashboard/approvalProcessActions';
import { withdrawApprovalDocAction } from '@/hooks/approval-dashboard/approvalWithdrawActions';
import type { ApprovalDocItem } from '@/hooks/approval-dashboard/types';
import type { AppUser } from '@/contexts/AuthContext';

vi.mock('sonner', () => ({
  toast: {
    success: vi.fn(),
    error: vi.fn(),
    warning: vi.fn(),
  },
}));

describe('W4 Approval Detail Actions via v2 Engines', () => {
  const testCompanyId = 'company-test-123';

  const approverUser: AppUser = {
    uid: 'user-approver-1',
    member_id: 'user-approver-1',
    user_name: '결재자',
    company_code: testCompanyId,
    branch: '본사',
    rank: '팀장',
    role: 'member',
  } as unknown as AppUser;

  const drafterUser: AppUser = {
    uid: 'user-drafter-1',
    member_id: 'user-drafter-1',
    user_name: '기안자',
    company_code: testCompanyId,
    branch: '본사',
    rank: '사원',
    role: 'member',
  } as unknown as AppUser;

  const sampleDoc: ApprovalDocItem = {
    id: 'c1111111-1111-4111-8111-111111111111',
    instance_id: 'c1111111-1111-4111-8111-111111111111',
    row_version: 1,
    status: 'PENDING',
    requester_uid: 'user-drafter-1',
    requester_name: '기안자',
    branch: '본사',
    current_step_index: 0,
    approval_line: [
      { step: 1, role: '팀장', name: '결재자', uid: 'user-approver-1', status: 'PENDING' },
    ],
  };

  const fetchMock = vi.fn(async (url: string | URL | Request, init?: RequestInit) => {
    const urlStr = typeof url === 'string' ? url : url.toString();
    const method = init?.method || 'GET';
    const headers = new Headers(init?.headers);
    const companyId = headers.get('x-company-id');

    if (urlStr === '/api/v2/engines/approval/act' && method === 'POST' && companyId === testCompanyId) {
      return {
        ok: true,
        status: 200,
        json: async () => ({ status: 'SUCCESS' }),
      } as Response;
    }

    return {
      ok: false,
      status: 400,
      json: async () => ({ error: 'INVALID_REQUEST' }),
    } as Response;
  });

  beforeEach(() => {
    vi.clearAllMocks();
    vi.stubGlobal('fetch', fetchMock);
  });

  it('should process approve and withdraw via v2 act endpoint', async () => {
    const approveResult = await processApprovalDocAction(
      sampleDoc.id,
      'APPROVED',
      '승인합니다.',
      [sampleDoc],
      approverUser
    );
    expect(approveResult).toBe(true);
    expect(fetchMock).toHaveBeenCalledWith(
      '/api/v2/engines/approval/act',
      expect.objectContaining({
        method: 'POST',
        body: expect.stringContaining('"action":"APPROVE"'),
      })
    );

    const withdrawResult = await withdrawApprovalDocAction(
      sampleDoc.id,
      [sampleDoc],
      drafterUser,
      '회수합니다.'
    );
    expect(withdrawResult).toBe(true);
    expect(fetchMock).toHaveBeenCalledWith(
      '/api/v2/engines/approval/act',
      expect.objectContaining({
        method: 'POST',
        body: expect.stringContaining('"action":"WITHDRAW"'),
      })
    );
  });

  it('v2 act 호출에 Supabase Bearer 를 붙인다', async () => {
    const restore = setAuthProviderForTest(fakeAuth('tok-appr').provider);
    try {
      await processApprovalDocAction(
        sampleDoc.id,
        'APPROVED',
        '승인합니다.',
        [sampleDoc],
        approverUser
      );
      await withdrawApprovalDocAction(
        sampleDoc.id,
        [sampleDoc],
        drafterUser,
        '회수합니다.'
      );

      const actCalls = fetchMock.mock.calls.filter(
        ([url]) => url === '/api/v2/engines/approval/act'
      );
      expect(actCalls.length).toBeGreaterThanOrEqual(2);
      for (const [, init] of actCalls) {
        expect(new Headers(init?.headers).get('Authorization')).toBe('Bearer tok-appr');
      }
    } finally {
      restore();
    }
  });

  it('should process reject via v2 act endpoint', async () => {
    const rejectResult = await processApprovalDocAction(
      sampleDoc.id,
      'REJECTED',
      '반려합니다.',
      [sampleDoc],
      approverUser
    );
    expect(rejectResult).toBe(true);
    expect(fetchMock).toHaveBeenCalledWith(
      '/api/v2/engines/approval/act',
      expect.objectContaining({
        method: 'POST',
        body: expect.stringContaining('"action":"REJECT"'),
      })
    );
  });
});
