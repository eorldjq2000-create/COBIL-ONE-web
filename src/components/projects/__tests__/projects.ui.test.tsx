// @vitest-environment jsdom
import React from 'react';
import { render, screen, waitFor, cleanup, fireEvent } from '@testing-library/react';
import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest';
import { setAuthProviderForTest } from '@/lib/v2/auth';
import { fakeAuth, jsonResponse } from '@/lib/v2/__tests__/fixtures';
import * as realtimeModule from '@/lib/v2/realtime';
import ProjectMain from '../ProjectMain';

vi.mock('@/contexts/LanguageContext', () => ({
  useLanguage: () => ({ t: (k: string) => k, lang: 'ko' }),
}));

vi.mock('@/components/common/ModalPortal', () => ({
  default: ({ children }: { children: React.ReactNode }) => <div data-portal="true">{children}</div>,
}));

vi.mock('@/contexts/AuthContext', () => ({
  useAuth: () => ({
    appUser: { uid: '22222222-2222-4222-8222-222222222222', role: 'admin', company_code: 'COMP' },
    currentViewBranchId: null,
  }),
}));

describe('Project UI (v2)', () => {
  const fetchMock = vi.fn<typeof fetch>();
  let restoreAuth: () => void;
  let subscribeSpy: ReturnType<typeof vi.spyOn>;

  beforeEach(() => {
    restoreAuth = setAuthProviderForTest(fakeAuth().provider);
    fetchMock.mockReset();
    vi.stubGlobal('fetch', fetchMock);
    subscribeSpy = vi.spyOn(realtimeModule, 'subscribeCompanyChanges').mockImplementation(() => () => {});
  });

  afterEach(() => {
    cleanup();
    subscribeSpy.mockRestore();
    restoreAuth();
    vi.unstubAllGlobals();
  });

  it('프로젝트 목록 렌더링, 거래처 연동 및 지어낸 열 배제 단언', async () => {
    fetchMock.mockImplementation(async (input) => {
      const url = String(input);
      if (url.includes('/api/v2/me')) {
        return jsonResponse({
          memberships: [{
            companyId: '11111111-1111-4111-8111-111111111111',
            memberId: '22222222-2222-4222-8222-222222222222',
            status: 'ACTIVE',
            validFrom: '2020-01-01',
            validTo: null,
          }],
        });
      }
      if (url.includes('/api/v2/r/parties')) {
        return jsonResponse({
          rows: [{ id: '44444444-4444-4444-8444-444444444444', legal_name: '삼성전자 주식회사' }],
          limit: 200, offset: 0,
        });
      }
      if (url.includes('/api/v2/r/projects')) {
        return jsonResponse({
          rows: [{
            id: '33333333-3333-4333-8333-333333333333',
            project_code: 'PRJ-2026-001',
            name: '스마트 팩토리 구축 사업',
            party_id: '44444444-4444-4444-8444-444444444444',
            starts_on: '2026-01-01',
            ends_on: '2026-12-31',
            status: 'PLANNED',
            created_at: '2026-11-08T09:00:00Z',
            row_version: 1,
            phantom_project_prop: 'PHANTOM_PROJECT_VAL',
          }],
          limit: 200, offset: 0,
        });
      }
      return jsonResponse({});
    });

    render(<ProjectMain />);

    await waitFor(() => {
      expect(screen.getByText(/PRJ-2026-001/)).toBeDefined();
      expect(screen.getByText(/스마트 팩토리 구축 사업/)).toBeDefined();
      expect(screen.getByText('삼성전자 주식회사')).toBeDefined();
    });

    // 지어낸 열 배제 단언
    expect(screen.queryByText('PHANTOM_PROJECT_VAL')).toBeNull();
  });

  it('새 프로젝트 생성 제출 시 Idempotency-Key와 함께 POST 요청 발송', async () => {
    let capturedMethod = '';
    let capturedHeaders: HeadersInit | undefined;

    fetchMock.mockImplementation(async (input, init) => {
      const url = String(input);
      if (url.includes('/api/v2/me')) {
        return jsonResponse({
          memberships: [{
            companyId: '11111111-1111-4111-8111-111111111111',
            memberId: '22222222-2222-4222-8222-222222222222',
            status: 'ACTIVE',
            validFrom: '2020-01-01',
            validTo: null,
          }],
        });
      }
      if (url.includes('/api/v2/r/parties')) {
        return jsonResponse({ rows: [], limit: 200, offset: 0 });
      }
      if (url.includes('/api/v2/r/projects')) {
        if (init?.method === 'POST') {
          capturedMethod = init.method;
          capturedHeaders = init.headers;
          return jsonResponse({
            id: '55555555-5555-4555-8555-555555555555',
            row_version: 1,
          });
        }
        return jsonResponse({ rows: [], limit: 200, offset: 0 });
      }
      return jsonResponse({});
    });

    render(<ProjectMain />);

    await waitFor(() => {
      expect(screen.getByText('새 프로젝트')).toBeDefined();
    });

    fireEvent.click(screen.getByText('새 프로젝트'));

    await waitFor(() => {
      expect(screen.getByLabelText('프로젝트 코드')).toBeDefined();
    });

    fireEvent.change(screen.getByLabelText('프로젝트 코드'), { target: { value: 'PRJ-2026-002' } });
    fireEvent.change(screen.getByLabelText('프로젝트명'), { target: { value: '신규 연구개발' } });
    fireEvent.change(screen.getByLabelText('시작일'), { target: { value: '2026-03-01' } });

    fireEvent.click(screen.getByText('생성'));

    await waitFor(() => {
      expect(capturedMethod).toBe('POST');
    });

    const headers = new Headers(capturedHeaders);
    expect(headers.get('idempotency-key')).toBeTruthy();
  });
});
