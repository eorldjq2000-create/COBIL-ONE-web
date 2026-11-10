// @vitest-environment jsdom
import React from 'react';
import { render, screen, waitFor, cleanup, fireEvent } from '@testing-library/react';
import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest';
import { setAuthProviderForTest } from '@/lib/v2/auth';
import { fakeAuth, jsonResponse } from '@/lib/v2/__tests__/fixtures';
import PrivacyRequestsContent from '../privacy-requests/components/PrivacyRequestsContent';

vi.mock('@/contexts/LanguageContext', () => ({
  useLanguage: () => ({ t: (k: string) => k, lang: 'ko' }),
}));

vi.mock('@/contexts/AuthContext', () => ({
  useAuth: () => ({
    appUser: { uid: 'usr-admin-1', role: 'admin', company_code: 'COMP-1111' },
    currentViewBranchId: null,
  }),
}));

vi.mock('sonner', () => ({
  toast: { success: vi.fn(), error: vi.fn(), info: vi.fn() },
}));

describe('PrivacyRequests UI (v2)', () => {
  const fetchMock = vi.fn<typeof fetch>();
  let restoreAuth: () => void;

  beforeEach(() => {
    restoreAuth = setAuthProviderForTest(fakeAuth().provider);
    fetchMock.mockReset();
    vi.stubGlobal('fetch', fetchMock);
  });

  afterEach(() => {
    cleanup();
    restoreAuth();
    vi.unstubAllGlobals();
  });

  it('should submit privacy request via /api/v2/operations/privacy-requests with idempotency key', async () => {
    let capturedReqHeaders: Record<string, string> = {};
    let capturedPostStatus = 0;
    let capturedResponseBody: any = null;

    fetchMock.mockImplementation(async (input, init) => {
      const url = String(input);
      const method = (init?.method || 'GET').toUpperCase();
      const headers = new Headers(init?.headers);

      if (url.includes('/api/v2/me')) {
        return jsonResponse({
          memberships: [{ companyId: 'COMP-1111', memberId: 'usr-admin-1', status: 'ACTIVE', validFrom: '2026-01-01', validTo: null }],
        });
      }

      if (url.includes('/api/v2/operations/privacy-requests')) {
        const companyHeader = headers.get('x-company-id');
        if (companyHeader !== 'COMP-1111') return jsonResponse({ error: 'INVALID_COMPANY' }, 400);

        if (method === 'GET') {
          return jsonResponse({
            privacy_requests: [{
              id: 'req-uuid-01', request_no: 'PR-REQ00001', request_type: 'ACCESS', type: 'ACCESS',
              subject_ref: 'PR-REQ00001', received_at: '2026-11-10T00:00:00.000Z', due_at: '2026-11-20T23:59:59.999Z',
              status: 'RECEIVED', memo: '열람 요청',
            }],
          });
        }

        if (method === 'POST') {
          const idemKey = headers.get('Idempotency-Key');
          capturedReqHeaders = { 'Idempotency-Key': idemKey || '', 'x-company-id': companyHeader };
          if (!idemKey) {
            capturedPostStatus = 400;
            return jsonResponse({ error: 'MISSING_IDEMPOTENCY_KEY' }, 400);
          }

          const resData = {
            privacy_request: {
              id: 'req-uuid-02', request_no: 'PR-NEW00002', request_type: 'DELETION', type: 'DELETION',
              subject_ref: 'PR-NEW00002', received_at: '2026-11-10T12:00:00.000Z', due_at: '2026-11-20T23:59:59.999Z',
              status: 'RECEIVED', memo: '탈퇴 회원 삭제',
            },
          };
          capturedPostStatus = 201;
          capturedResponseBody = resData;
          return jsonResponse(resData, 201);
        }
      }

      return jsonResponse({ error: 'NOT_FOUND' }, 404);
    });

    render(<PrivacyRequestsContent />);
    await waitFor(() => { expect(screen.getByText('PR-REQ00001')).toBeDefined(); });

    fireEvent.click(screen.getByText('privacy_req_new_btn'));
    fireEvent.change(screen.getByPlaceholderText('privacy_req_name_ph'), { target: { value: '홍길동' } });
    fireEvent.change(screen.getByPlaceholderText('privacy_req_contact_ph'), { target: { value: 'hong@example.com' } });
    fireEvent.click(screen.getByText('privacy_req_submit'));

    await waitFor(() => { expect(capturedPostStatus).toBe(201); });
    expect(capturedReqHeaders['Idempotency-Key']).toBeDefined();
    expect(capturedReqHeaders['Idempotency-Key']).not.toBe('');
    expect(capturedPostStatus).toBe(201);
    expect(capturedResponseBody.privacy_request.request_no).toMatch(/^PR-/);
  });

  it('should reuse idempotency key on retry after network failure', async () => {
    const capturedKeys: string[] = [];
    let callCount = 0;

    fetchMock.mockImplementation(async (input, init) => {
      const url = String(input);
      const method = (init?.method || 'GET').toUpperCase();
      const headers = new Headers(init?.headers);

      if (url.includes('/api/v2/me')) {
        return jsonResponse({
          memberships: [{ companyId: 'COMP-1111', memberId: 'usr-admin-1', status: 'ACTIVE', validFrom: '2026-01-01', validTo: null }],
        });
      }
      if (url.includes('/api/v2/operations/privacy-requests')) {
        if (method === 'GET') return jsonResponse({ privacy_requests: [] });
        if (method === 'POST') {
          capturedKeys.push(headers.get('Idempotency-Key') || '');
          callCount++;
          if (callCount === 1) return jsonResponse({ error: 'SERVER_ERROR' }, 500);
          return jsonResponse({
            privacy_request: { id: 'req-03', request_no: 'PR-RETRY01', request_type: 'ACCESS', received_at: '2026-11-10T00:00:00Z', due_at: '2026-11-20T00:00:00Z', status: 'RECEIVED' },
          }, 201);
        }
      }
      return jsonResponse({ error: 'NOT_FOUND' }, 404);
    });

    render(<PrivacyRequestsContent />);
    await waitFor(() => expect(screen.getByText('privacy_req_empty')).toBeDefined());

    fireEvent.click(screen.getByText('privacy_req_new_btn'));
    fireEvent.change(screen.getByPlaceholderText('privacy_req_name_ph'), { target: { value: '홍길동' } });
    fireEvent.change(screen.getByPlaceholderText('privacy_req_contact_ph'), { target: { value: 'retry@example.com' } });

    const submitBtn = screen.getByText('privacy_req_submit');
    fireEvent.click(submitBtn);
    await waitFor(() => expect(callCount).toBe(1));

    fireEvent.click(submitBtn);
    await waitFor(() => expect(callCount).toBe(2));

    expect(capturedKeys).toHaveLength(2);
    expect(capturedKeys[0]).toBe(capturedKeys[1]);
    expect(capturedKeys[0]).not.toBe('');
  });
});
