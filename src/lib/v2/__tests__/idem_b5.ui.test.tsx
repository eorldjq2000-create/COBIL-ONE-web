// @vitest-environment jsdom
import React from 'react';
import { act, cleanup, fireEvent, render, screen, waitFor } from '@testing-library/react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { setAuthProviderForTest } from '@/lib/v2/auth';
import { fakeAuth, jsonResponse } from '@/lib/v2/__tests__/fixtures';
import { MonthlyActualTab } from '@/components/costing/MonthlyActualTab';
import WithholdingPage from '@/app/[lang]/hr/withholding/page';
import { PostingModeSetting } from '@/app/[lang]/finance/journal-entries/components/PostingModeSetting';

const mockAuthValue = {
  me: {
    currentCompanyId: '00000000-0000-0000-0000-000000000001',
    memberships: [{
      companyId: '00000000-0000-0000-0000-000000000001', memberId: '00000000-0000-0000-0000-000000000002',
      status: 'ACTIVE', validFrom: '2020-01-01', validTo: null,
    }],
    profile: { branches: [] },
  },
  currentViewBranchId: null,
  appUser: { uid: 'u-1', company_id: '00000000-0000-0000-0000-000000000001', company_code: 'COMP_TEST', role: 'admin' },
  loading: false, error: null,
};

vi.mock('@/contexts/AuthContext', () => ({ useAuth: () => mockAuthValue }));
vi.mock('@/contexts/LanguageContext', () => ({ useLanguage: () => ({ t: (k: string) => k }) }));
vi.mock('sonner', () => ({ toast: { success: vi.fn(), error: vi.fn(), info: vi.fn() } }));

describe('PGR38-ID5: 멱등키 고정 및 의존성 보호 (idem_b5)', () => {
  const fetchMock = vi.fn<typeof fetch>();
  let restoreAuth: () => void;

  beforeEach(() => {
    restoreAuth = setAuthProviderForTest(fakeAuth().provider);
    vi.stubGlobal('fetch', fetchMock.mockReset());
  });

  afterEach(() => {
    cleanup();
    restoreAuth();
    vi.unstubAllGlobals();
  });

  const getPostKeys = (pathPart: string) => fetchMock.mock.calls
    .filter(([u, i]) => String(u).includes(pathPart) && (i?.method || 'GET').toUpperCase() === 'POST')
    .map(([, i]) => new Headers(i?.headers).get('idempotency-key'));

  describe('호출부 1: MonthlyActualTab (/api/v2/engines/costing/run)', () => {
    it('(a) 첫 호출 실패 시 재시도해도 동일 Idempotency-Key 유지, (b) 성공 후 새 작업은 다른 키 발급, (c) 키 비어있지 않음', async () => {
      fetchMock.mockImplementation(async (input, init) => {
        const url = String(input), m = (init?.method || 'GET').toUpperCase();
        if (url.includes('/api/v2/r/items')) return jsonResponse({ rows: [], limit: 50, offset: 0 });
        if (url.includes('/api/v2/engines/costing') && m === 'GET') return jsonResponse({ rows: [] });
        if (url.includes('/api/v2/engines/costing/run') && m === 'POST') {
          const count = getPostKeys('/api/v2/engines/costing/run').length;
          return count === 1 ? jsonResponse({ error: 'FAIL' }, 500) : jsonResponse({ run: { id: `c-${count}` } }, 201);
        }
        return jsonResponse({});
      });

      await act(async () => { render(<MonthlyActualTab />); });
      const btn = screen.getByRole('button', { name: '계산' });

      await act(async () => { fireEvent.click(btn); });
      await waitFor(() => expect(getPostKeys('/api/v2/engines/costing/run').length).toBe(1));
      const [key1] = getPostKeys('/api/v2/engines/costing/run');
      expect(key1).toBeTruthy(); // (c) 비어있지 않음

      await act(async () => { fireEvent.click(btn); });
      await waitFor(() => expect(getPostKeys('/api/v2/engines/costing/run').length).toBe(2));
      const [, key2] = getPostKeys('/api/v2/engines/costing/run');
      expect(key2).toBe(key1); // (a) 실패 후 재시도 동일 키

      await act(async () => { fireEvent.click(btn); });
      await waitFor(() => expect(getPostKeys('/api/v2/engines/costing/run').length).toBe(3));
      const [, , key3] = getPostKeys('/api/v2/engines/costing/run');
      expect(key3).toBeTruthy();
      expect(key3).not.toBe(key1); // (b) 성공 후 새 작업은 다른 키
    });
  });

  describe('호출부 2: WithholdingPage (/api/v2/engines/withholding/filing/run)', () => {
    it('(a) 첫 호출 실패 시 재시도해도 동일 Idempotency-Key 유지, (b) 성공 후 새 작업은 다른 키 발급, (c) 키 비어있지 않음', async () => {
      fetchMock.mockImplementation(async (input, init) => {
        const url = String(input), m = (init?.method || 'GET').toUpperCase();
        if (url.includes('/api/v2/r/withholding-filings')) return jsonResponse({ rows: [], limit: 200, offset: 0 });
        if (url.includes('/api/v2/engines/withholding/filing/run') && m === 'POST') {
          const count = getPostKeys('/api/v2/engines/withholding/filing/run').length;
          return count === 1 ? jsonResponse({ error: 'FAIL' }, 500) : jsonResponse({ success: true });
        }
        return jsonResponse({});
      });

      await act(async () => { render(<WithholdingPage />); });
      const btn = screen.getByRole('button', { name: '원천세 집계 실행' });

      await act(async () => { fireEvent.click(btn); });
      await waitFor(() => expect(getPostKeys('/api/v2/engines/withholding/filing/run').length).toBe(1));
      const [key1] = getPostKeys('/api/v2/engines/withholding/filing/run');
      expect(key1).toBeTruthy(); // (c) 비어있지 않음

      await act(async () => { fireEvent.click(btn); });
      await waitFor(() => expect(getPostKeys('/api/v2/engines/withholding/filing/run').length).toBe(2));
      const [, key2] = getPostKeys('/api/v2/engines/withholding/filing/run');
      expect(key2).toBe(key1); // (a) 실패 후 재시도 동일 키

      await act(async () => { fireEvent.click(btn); });
      await waitFor(() => expect(getPostKeys('/api/v2/engines/withholding/filing/run').length).toBe(3));
      const [, , key3] = getPostKeys('/api/v2/engines/withholding/filing/run');
      expect(key3).toBeTruthy();
      expect(key3).not.toBe(key1); // (b) 성공 후 새 작업은 다른 키
    });
  });

  describe('의존성 보호: PostingModeSetting (/api/finance/settings/posting-mode)', () => {
    it('(d) 같은 props 로 다시 렌더해도 조회 fetch 호출 수가 늘지 않는다', async () => {
      fetchMock.mockImplementation(async (input) => {
        if (String(input).includes('/api/finance/settings/posting-mode')) return jsonResponse({ mode: 'IMPORTANT_ONLY' });
        return jsonResponse({});
      });

      const onClose = vi.fn();
      let res: any;
      await act(async () => { res = render(<PostingModeSetting isOpen={true} onClose={onClose} />); });
      const getCalls1 = fetchMock.mock.calls.filter(([u]) => String(u).includes('/api/finance/settings/posting-mode'));
      expect(getCalls1.length).toBe(1);

      await act(async () => { res.rerender(<PostingModeSetting isOpen={true} onClose={onClose} />); });
      const getCalls2 = fetchMock.mock.calls.filter(([u]) => String(u).includes('/api/finance/settings/posting-mode'));
      expect(getCalls2.length).toBe(1); // (d) 같은 props 로 다시 렌더해도 fetch 호출 수 유지
    });
  });
});
