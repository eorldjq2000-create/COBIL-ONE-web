// @vitest-environment jsdom
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { act, cleanup, fireEvent, render, renderHook, screen, waitFor } from '@testing-library/react';
import React from 'react';
import { setAuthProviderForTest } from '@/lib/v2/auth';
import { fakeAuth } from '@/lib/v2/__tests__/fixtures';

const mockAppUser = {
  uid: '11111111-1111-4111-8111-111111111111',
  member_id: '33333333-3333-4333-8333-333333333333',
  company_code: 'COMP_A',
  company_id: 'COMP_A',
  user_name: '위임자 본인',
};

vi.mock('@/contexts/AuthContext', () => ({
  useAuth: () => ({ appUser: mockAppUser }),
}));

vi.mock('@/contexts/LanguageContext', () => ({
  useLanguage: () => ({ t: (k: string) => k, lang: 'ko' }),
}));

vi.mock('sonner', () => ({
  toast: { success: vi.fn(), error: vi.fn() },
}));

const mockStaff = [
  { uid: '22222222-2222-4222-8222-222222222222', member_id: '44444444-4444-4444-8444-444444444444', user_name: '대리인 동료', rank: '대리', branch: '본사', is_approved: true },
  { uid: '55555555-5555-4555-8555-555555555555', user_name: '회원없는 직원', rank: '사원', branch: '본사', is_approved: true, member_id: null },
];

vi.mock('@/hooks/useStaffManagement', () => ({
  useStaffManagement: () => ({ staff: mockStaff }),
}));

import { useProxyDelegations } from '@/hooks/approval/useProxyDelegations';
import ProxyDelegationModal from '@/components/approval/ProxyDelegationModal';

describe('useProxyDelegations v2 migration', () => {
  const fetchMock = vi.fn<typeof fetch>();
  let restoreAuth: () => void;

  const activeRow = {
    id: 'del-uuid-1',
    delegator_id: '33333333-3333-4333-8333-333333333333',
    delegate_id: '44444444-4444-4444-8444-444444444444',
    starts_at: '2026-11-10T00:00:00.000Z',
    ends_at: '2026-11-17T23:59:59.999Z',
    status: 'ACTIVE',
    resource_filter: {
      reason: '출장으로 인한 대결',
      proxy_name: '대리인 동료',
    },
  };

  const setupMockFetch = () => {
    fetchMock.mockImplementation(async (input: RequestInfo | URL, init?: RequestInit) => {
      const url = String(input);
      const method = (init?.method || 'GET').toUpperCase();
      const headers = new Headers(init?.headers);
      const companyHeader = headers.get('x-company-id');

      if (!companyHeader || companyHeader !== 'COMP_A') {
        return new Response(JSON.stringify({ error: 'x-company-id missing or invalid' }), {
          status: 400,
          headers: { 'Content-Type': 'application/json' },
        });
      }

      if (url.includes('/api/v2/r/approval-delegations') && method === 'GET') {
        return new Response(JSON.stringify({ rows: [activeRow] }), {
          status: 200,
          headers: { 'Content-Type': 'application/json' },
        });
      }

      if (url.endsWith('/api/v2/r/approval-delegations') && method === 'POST') {
        const body = JSON.parse(String(init?.body || '{}'));
        if (!body.delegator_id || !body.delegate_id || !body.starts_at || !body.ends_at) {
          return new Response(JSON.stringify({ error: 'VALIDATION_ERROR' }), {
            status: 400,
            headers: { 'Content-Type': 'application/json' },
          });
        }
        return new Response(JSON.stringify(activeRow), {
          status: 201,
          headers: { 'Content-Type': 'application/json' },
        });
      }

      if (/\/api\/v2\/r\/approval-delegations\/.*\/cancel/.test(url) && method === 'POST') {
        const body = JSON.parse(String(init?.body || '{}'));
        if (!body.reason) {
          return new Response(JSON.stringify({ error: 'CANCEL_REASON_REQUIRED' }), {
            status: 400,
            headers: { 'Content-Type': 'application/json' },
          });
        }
        return new Response(JSON.stringify({ ...activeRow, status: 'CANCELLED' }), {
          status: 200,
          headers: { 'Content-Type': 'application/json' },
        });
      }

      return new Response(JSON.stringify({ error: `Unhandled request: ${method} ${url}` }), {
        status: 400,
        headers: { 'Content-Type': 'application/json' },
      });
    });
  };

  beforeEach(() => {
    vi.clearAllMocks();
    restoreAuth = setAuthProviderForTest(fakeAuth().provider);
    vi.stubGlobal('fetch', fetchMock);
    setupMockFetch();
  });

  afterEach(() => {
    cleanup();
    restoreAuth();
    vi.unstubAllGlobals();
  });

  it('should create proxy delegation via v2 r/approval-delegations', async () => {
    const { result } = renderHook(() => useProxyDelegations());

    await act(async () => {
      await result.current.createDelegation({
        proxy_uid: '22222222-2222-4222-8222-222222222222',
        start_date: '2026-11-10',
        end_date: '2026-11-17',
        reason: '출장으로 인한 대결',
      });
    });

    expect(fetchMock).toHaveBeenCalledWith(
      '/api/v2/r/approval-delegations',
      expect.objectContaining({ method: 'POST' })
    );
    expect(result.current.delegations[0].status).toBe('ACTIVE');
  });

  it('should revoke proxy delegation via v2 r/approval-delegations cancel endpoint', async () => {
    const { result } = renderHook(() => useProxyDelegations());

    await act(async () => {
      await result.current.revokeDelegation('del-uuid-1');
    });

    expect(fetchMock).toHaveBeenCalledWith(
      expect.stringMatching(/\/api\/v2\/r\/approval-delegations\/.*\/cancel/),
      expect.objectContaining({ method: 'POST' })
    );
  });

  it('should render ProxyDelegationModal with active delegations and allow revocation', async () => {
    const onClose = vi.fn();
    render(<ProxyDelegationModal isOpen={true} onClose={onClose} />);

    await waitFor(() => {
      expect(screen.getByText('부재자 결재 권한 위임')).toBeDefined();
    });

    await waitFor(() => {
      expect(screen.getByText('대리인 동료')).toBeDefined();
      expect(screen.getByText('출장으로 인한 대결')).toBeDefined();
    });

    const cancelBtn = screen.getByRole('button', { name: /취소/i });
    await act(async () => {
      fireEvent.click(cancelBtn);
    });

    expect(fetchMock).toHaveBeenCalledWith(
      expect.stringMatching(/\/api\/v2\/r\/approval-delegations\/del-uuid-1\/cancel/),
      expect.objectContaining({ method: 'POST' })
    );
  });

  it('PGR138: 위임자를 지정하지 않으면 로그인 회원 id 를 delegator_id 로 보낸다', async () => {
    const { result } = renderHook(() => useProxyDelegations());
    await act(async () => { await result.current.createDelegation({ proxy_uid: '44444444-4444-4444-8444-444444444444', start_date: '2026-11-10', end_date: '2026-11-17' }); });
    const post = fetchMock.mock.calls.find(([, init]) => (init?.method || '').toUpperCase() === 'POST');
    const body = JSON.parse(String(post?.[1]?.body || '{}'));
    expect(body.delegator_id).toBe('33333333-3333-4333-8333-333333333333'); expect(body.delegate_id).toBe('44444444-4444-4444-8444-444444444444');
  });
  it('PGR138: 모달은 대리인의 회원 id 를 보내고 회원 id 없는 직원은 후보에서 뺀다', async () => {
    render(<ProxyDelegationModal isOpen={true} onClose={vi.fn()} />);
    await waitFor(() => expect(screen.getByText('대리인 동료')).toBeDefined());
    const select = screen.getByRole('combobox') as HTMLSelectElement;
    expect(Array.from(select.options).map((o) => o.value)).toEqual(['44444444-4444-4444-8444-444444444444']);
    await act(async () => { fireEvent.click(screen.getByRole('button', { name: '위임 등록' })); });
    await waitFor(() => { const post = fetchMock.mock.calls.find(([, init]) => (init?.method || '').toUpperCase() === 'POST'); expect(post).toBeDefined(); const body = JSON.parse(String(post?.[1]?.body || '{}')); expect(body.delegate_id).toBe('44444444-4444-4444-8444-444444444444'); expect(body.delegator_id).toBe('33333333-3333-4333-8333-333333333333'); });
  });
});
