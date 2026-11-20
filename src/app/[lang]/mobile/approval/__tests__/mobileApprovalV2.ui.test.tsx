// @vitest-environment jsdom
import React from 'react';
import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest';
import { render, screen, fireEvent, waitFor, cleanup } from '@testing-library/react';
import MobileApprovalContent from '../components/MobileApprovalContent';
import { setAuthProviderForTest } from '@/lib/v2/auth';
import { fakeAuth } from '@/lib/v2/__tests__/fixtures';

let currentAppUser: any;
vi.mock('@/contexts/AuthContext', () => ({
  useAuth: () => ({ appUser: currentAppUser, currentUser: { getIdToken: async () => 'tok' } }),
}));
vi.mock('@/contexts/LanguageContext', () => ({
  useLanguage: () => ({ t: (k: string) => k, formatCurrency: (n: number) => `${n}원` }),
}));
vi.mock('next/navigation', () => ({ useSearchParams: () => new URLSearchParams() }));
vi.mock('sonner', () => ({ toast: { error: vi.fn(), success: vi.fn() } }));

vi.mock('@/components/approval/components/FullScreenSignatureModal', () => ({
  default: ({ isOpen, onApply }: { isOpen: boolean; onApply: (s: string) => void }) => {
    if (!isOpen) return null;
    return (
      <div data-testid="sign-modal">
        <button onClick={() => onApply('data:image/png;base64,iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mNk+M9QDwADhgGAWjR9awAAAABJRU5ErkJggg==')}>
          서명적용
        </button>
      </div>
    );
  },
}));

describe('MobileApproval v2 UI', () => {
  let fetchMock: any;
  let restoreAuth: () => void;

  beforeEach(() => {
    vi.clearAllMocks();
    restoreAuth = setAuthProviderForTest(fakeAuth().provider);
    currentAppUser = {
      uid: 'u-1', member_id: 'u-1', company_code: 'COMP-A', role: 'admin', name: '나',
      stamp_url: 'data:image/png;base64,iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mNk+M9QDwADhgGAWjR9awAAAABJRU5ErkJggg==',
    };
    fetchMock = vi.fn(async (input: RequestInfo | URL, init?: RequestInit) => {
      const url = typeof input === 'string' ? input : input.toString();
      const method = (init?.method || 'GET').toUpperCase();
      const headers = new Headers(init?.headers);
      if (headers.get('x-company-id') !== 'COMP-A') return new Response(JSON.stringify({ error: 'FORBIDDEN' }), { status: 403 });

      if (url.includes('/api/v2/engines/approval/inbox') && method === 'GET') {
        return new Response(JSON.stringify({
          rows: [{
            id: 'step-1', instance_id: 'inst-1', document_type: 'purchase_order', document_id: 'doc-1',
            requester_id: 'u-other', requester_name: '홍길동', title: '비품 구매 신청', amount: 100000,
            row_version: 1, status: 'PENDING', approval_line: [{ uid: 'u-1', status: 'PENDING' }], current_step_index: 0,
          }],
        }), { status: 200, headers: { 'Content-Type': 'application/json' } });
      }
      if (url.includes('/api/v2/r/approval-instances/inst-1') && method === 'GET') {
        return new Response(JSON.stringify({ id: 'inst-1', row_version: 1, status: 'PENDING' }), { status: 200, headers: { 'Content-Type': 'application/json' } });
      }
      if (url.includes('/api/v2/files/upload-intent') && method === 'POST') {
        return new Response(JSON.stringify({ file_id: 'file-sig-1', upload_url: '/api/v2/files/mock-put' }), { status: 201, headers: { 'Content-Type': 'application/json' } });
      }
      if (url.includes('/api/v2/files/mock-put') && method === 'PUT') return new Response(JSON.stringify({ ok: true }), { status: 200 });
      if (url.includes('/api/v2/files/file-sig-1/complete') && method === 'POST') return new Response(JSON.stringify({ ok: true }), { status: 200 });
      if (url.includes('/api/v2/engines/approval/act') && method === 'POST') {
        return new Response(JSON.stringify({ success: true, stepDone: true }), { status: 200, headers: { 'Content-Type': 'application/json' } });
      }
      return new Response(JSON.stringify({ error: 'NOT_FOUND' }), { status: 404 });
    });
    global.fetch = fetchMock;
  });

  afterEach(() => { cleanup(); restoreAuth?.(); });

  it('should load mobile approval list via v2 inbox and act via v2 act', async () => {
    currentAppUser.stamp_url = undefined; // 서명 패드 모달 트리거
    render(<MobileApprovalContent />);
    await waitFor(() => expect(fetchMock).toHaveBeenCalledWith(expect.stringContaining('/api/v2/engines/approval/inbox'), expect.anything()));

    const card = await screen.findByText('비품 구매 신청');
    fireEvent.click(card);

    const signBtn = await screen.findByText('서명하고 승인');
    fireEvent.click(signBtn);

    const applyBtn = await screen.findByText('서명적용');
    fireEvent.click(applyBtn);

    await waitFor(() => expect(fetchMock).toHaveBeenCalledWith('/api/v2/engines/approval/act', expect.objectContaining({ method: 'POST' })));

    const actCall = fetchMock.mock.calls.find((c: any[]) => c[0] === '/api/v2/engines/approval/act');
    const actBody = JSON.parse(actCall[1].body);
    expect(actBody).toMatchObject({ instance_id: 'inst-1', action: 'APPROVE', expected_version: 1, signature_file_id: 'file-sig-1' });
    expect(fetchMock.mock.calls.filter((c: any[]) => String(c[0]).includes('/api/approval/approve'))).toHaveLength(0);
  });

  it('도장 승인도 업로드 후 act 본문에 signature_file_id 가 전달되어야 함', async () => {
    render(<MobileApprovalContent />);
    const card = await screen.findByText('비품 구매 신청');
    fireEvent.click(card);

    const stampBtn = await screen.findByText('도장으로 승인');
    fireEvent.click(stampBtn);

    await waitFor(() => expect(fetchMock).toHaveBeenCalledWith('/api/v2/engines/approval/act', expect.objectContaining({ method: 'POST' })));
    const actCall = fetchMock.mock.calls.find((c: any[]) => c[0] === '/api/v2/engines/approval/act');
    const actBody = JSON.parse(actCall[1].body);
    expect(actBody).toMatchObject({ instance_id: 'inst-1', action: 'APPROVE', signature_file_id: 'file-sig-1' });
  });

  it('반려 시 signature_file_id 없고 comment 가 포함되어야 함', async () => {
    render(<MobileApprovalContent />);
    const card = await screen.findByText('비품 구매 신청');
    fireEvent.click(card);

    const rejBtn = await screen.findByText('반려');
    fireEvent.click(rejBtn);

    const textarea = screen.getByPlaceholderText('반려 사유를 입력하세요 (필수)...');
    fireEvent.change(textarea, { target: { value: '예산 초과' } });

    const confirmBtn = screen.getByText('반려 확정');
    fireEvent.click(confirmBtn);

    await waitFor(() => expect(fetchMock).toHaveBeenCalledWith('/api/v2/engines/approval/act', expect.objectContaining({ method: 'POST' })));
    const actCall = fetchMock.mock.calls.find((c: any[]) => c[0] === '/api/v2/engines/approval/act');
    const actBody = JSON.parse(actCall[1].body);
    expect(actBody.action).toBe('REJECT');
    expect(actBody.comment).toBe('예산 초과');
    expect(actBody.signature_file_id).toBeUndefined();
  });

  it('승인 재시도 시 두 act 요청의 Idempotency-Key 는 동일해야 함', async () => {
    let actCalls = 0;
    fetchMock = vi.fn(async (input: RequestInfo | URL, init?: RequestInit) => {
      const url = typeof input === 'string' ? input : input.toString();
      const headers = new Headers(init?.headers);
      if (headers.get('x-company-id') !== 'COMP-A') return new Response(JSON.stringify({ error: 'FORBIDDEN' }), { status: 403 });
      if (url.includes('/api/v2/engines/approval/inbox')) return new Response(JSON.stringify({
        rows: [{ id: 'step-1', instance_id: 'inst-retry-1', document_type: 'po', document_id: 'doc-1', requester_id: 'u-other', title: '재시도 테스트', row_version: 1, status: 'PENDING', approval_line: [{ uid: 'u-1', status: 'PENDING' }], current_step_index: 0 }],
      }), { status: 200, headers: { 'Content-Type': 'application/json' } });
      if (url.includes('/api/v2/files/upload-intent')) return new Response(JSON.stringify({ file_id: 'file-1', upload_url: '/api/v2/files/mock-put' }), { status: 201 });
      if (url.includes('/api/v2/files/mock-put')) return new Response(JSON.stringify({ ok: true }), { status: 200 });
      if (url.includes('/api/v2/files/file-1/complete')) return new Response(JSON.stringify({ ok: true }), { status: 200 });
      if (url.includes('/api/v2/engines/approval/act')) {
        actCalls++;
        if (actCalls === 1) return new Response(JSON.stringify({ error: 'TIMEOUT' }), { status: 504 });
        return new Response(JSON.stringify({ success: true, stepDone: true }), { status: 200 });
      }
      return new Response(JSON.stringify({ ok: true }), { status: 200 });
    });
    global.fetch = fetchMock;

    render(<MobileApprovalContent />);
    const card = await screen.findByText('재시도 테스트');
    fireEvent.click(card);

    const stampBtn = await screen.findByText('도장으로 승인');
    fireEvent.click(stampBtn); // 1st try (504)
    await waitFor(() => expect(actCalls).toBe(1));

    fireEvent.click(stampBtn); // 2nd try (retry)
    await waitFor(() => expect(actCalls).toBe(2));

    const actReqs = fetchMock.mock.calls.filter((c: any[]) => c[0] === '/api/v2/engines/approval/act');
    const key1 = new Headers(actReqs[0][1]?.headers).get('Idempotency-Key');
    const key2 = new Headers(actReqs[1][1]?.headers).get('Idempotency-Key');
    expect(key1).toBeTruthy();
    expect(key1).toBe(key2);
  });
});
