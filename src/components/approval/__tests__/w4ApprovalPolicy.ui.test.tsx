// @vitest-environment jsdom
import React from 'react';
import { cleanup, fireEvent, render, screen, waitFor } from '@testing-library/react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { setAuthProviderForTest } from '@/lib/v2/auth';
import { fakeAuth, jsonResponse } from '@/lib/v2/__tests__/fixtures';
import ApprovalPolicyManage from '@/components/approval/policy/ApprovalPolicyManage';

const companyId = '11111111-1111-4111-8111-111111111111';

vi.mock('@/contexts/LanguageContext', () => ({
  useLanguage: () => ({ t: (key: string) => key, formatCurrency: String }),
}));
vi.mock('@/contexts/AuthContext', () => ({
  useAuth: () => ({
    appUser: { company_code: 'COMP_A', role: 'admin' },
    activeCompanyId: '11111111-1111-4111-8111-111111111111',
    currentViewBranchId: null,
  }),
}));
vi.mock('sonner', () => ({
  toast: {
    success: vi.fn(),
    error: vi.fn(),
  },
}));
vi.mock('@/lib/firebase', () => ({ db: {} }));
vi.mock('firebase/firestore', () => ({
  doc: vi.fn(),
  onSnapshot: vi.fn((_reference, next) => {
    next({ exists: () => false });
    return vi.fn();
  }),
}));

// 이 저장소에는 jest-dom 의존성이 없어 DOM 포함 여부만 직접 검사한다.
expect.extend({
  toBeInTheDocument(received: unknown) {
    return {
      pass: received instanceof HTMLElement && document.contains(received),
      message: () => '기대 요소가 현재 문서에 있어야 합니다.',
    };
  },
});
declare module 'vitest' {
  interface Assertion<T> {
    toBeInTheDocument(): T;
  }
}

describe('W4 approval policy v2 migration', () => {
  const unavailableRequests: string[] = [];
  let restoreAuth: () => void;

  beforeEach(() => {
    unavailableRequests.length = 0;
    restoreAuth = setAuthProviderForTest(fakeAuth().provider);
    vi.stubGlobal('fetch', vi.fn<typeof fetch>(async (input, init) => {
      const path = String(input);
      const method = (init?.method ?? 'GET').toUpperCase();
      const headers = new Headers(init?.headers);
      if (path === '/api/v2/operations/settings' && method === 'GET' &&
          headers.get('x-company-id') === companyId) {
        unavailableRequests.push(path);
        return jsonResponse({ error: { code: 'NOT_FOUND' } }, 404);
      }
      return new Response(JSON.stringify({ error: 'TEST_REQUEST_MISMATCH' }), { status: 400 });
    }));
  });

  afterEach(() => {
    cleanup();
    restoreAuth();
    vi.unstubAllGlobals();
  });

  it('should fallback safely when v2 approval policy endpoint is unavailable', async () => {
    render(<ApprovalPolicyManage />);

    expect(screen.getByText('전자결재 승인 정책 설정')).toBeInTheDocument();
    expect(screen.queryByText(/Unhandled Runtime Error/i)).toBeNull();
    // 레거시 훅만 구동해도 앞의 표시 단언이 만족되므로 실제 v2 조회도 확인한다.
    await waitFor(() => expect(unavailableRequests).toHaveLength(1));
    expect(screen.getByText('전자결재 승인 정책 설정')).toBeInTheDocument();
    expect(screen.queryByText(/Unhandled Runtime Error/i)).toBeNull();
  });

  it('saves approval policy by sending POST /api/v2/operations/settings with setting_key approval_policy', async () => {
    const postRequests: Array<{ path: string; body: any }> = [];

    vi.stubGlobal('fetch', vi.fn<typeof fetch>(async (input, init) => {
      const path = String(input);
      const method = (init?.method ?? 'GET').toUpperCase();
      const headers = new Headers(init?.headers);

      if (path === '/api/v2/operations/settings' && headers.get('x-company-id') === companyId) {
        if (method === 'GET') {
          return jsonResponse({ settings: [] });
        }
        if (method === 'POST') {
          const body = JSON.parse(String(init?.body));
          postRequests.push({ path, body });
          return jsonResponse({
            setting: {
              setting_key: 'approval_policy',
              value: body.value,
            },
          });
        }
      }
      return new Response(JSON.stringify({ error: 'TEST_REQUEST_MISMATCH' }), { status: 400 });
    }));

    render(<ApprovalPolicyManage />);
    expect(screen.getByText('전자결재 승인 정책 설정')).toBeInTheDocument();

    const saveButton = await screen.findByRole('button', { name: /정책 저장/i });
    expect(saveButton).toBeInTheDocument();

    fireEvent.click(saveButton);

    await waitFor(() => expect(postRequests).toHaveLength(1));
    expect(postRequests[0].path).toBe('/api/v2/operations/settings');
    expect(postRequests[0].body.setting_key).toBe('approval_policy');
    expect(postRequests[0].body.value.signPolicyMode).toBe('FLEXIBLE');
    expect(postRequests[0].body.value.updated_at).toBeUndefined();
    expect(postRequests[0].body.value.updated_by).toBeUndefined();
  });
});
