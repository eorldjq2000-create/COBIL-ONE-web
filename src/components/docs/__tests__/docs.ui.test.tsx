// @vitest-environment jsdom
import React from 'react';
import { render, screen, waitFor, cleanup, fireEvent } from '@testing-library/react';
import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest';
import { setAuthProviderForTest } from '@/lib/v2/auth';
import { fakeAuth, jsonResponse } from '@/lib/v2/__tests__/fixtures';
import * as realtimeModule from '@/lib/v2/realtime';
import DocLibraryMain from '../DocLibraryMain';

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

describe('DocLibrary UI (v2)', () => {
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

  it('문서 및 폴더 목록 렌더링, 지어낸 열 배제 단언', async () => {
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
      if (url.includes('/api/v2/r/doc-folders')) {
        return jsonResponse({
          rows: [{
            id: '33333333-3333-4333-8333-333333333333',
            parent_id: null,
            folder_name: '인사 규정집',
            folder_path: '/hr',
            status: 'ACTIVE',
            created_at: '2026-11-08T09:00:00Z',
          }],
          limit: 200, offset: 0,
        });
      }
      if (url.includes('/api/v2/r/doc-documents')) {
        return jsonResponse({
          rows: [{
            id: '44444444-4444-4444-8444-444444444444',
            folder_id: '33333333-3333-4333-8333-333333333333',
            document_no: 'DOC-2026-001',
            title: '취업규칙 개정안',
            current_version: 1,
            status: 'ACTIVE',
            created_at: '2026-11-08T09:00:00Z',
            row_version: 1,
            phantom_doc_prop: 'PHANTOM_DOC_VAL',
          }],
          limit: 200, offset: 0,
        });
      }
      return jsonResponse({});
    });

    render(<DocLibraryMain />);

    await waitFor(() => {
      expect(screen.getByText('인사 규정집')).toBeDefined();
      expect(screen.getByText('취업규칙 개정안')).toBeDefined();
    });

    // 지어낸 열 배제 단언
    expect(screen.queryByText('PHANTOM_DOC_VAL')).toBeNull();
  });

  it('새 폴더 생성 제출 시 Idempotency-Key와 함께 POST 요청 발송', async () => {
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
      if (url.includes('/api/v2/r/doc-folders')) {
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
      if (url.includes('/api/v2/r/doc-documents')) {
        return jsonResponse({ rows: [], limit: 200, offset: 0 });
      }
      return jsonResponse({});
    });

    render(<DocLibraryMain />);

    await waitFor(() => {
      expect(screen.getByText('새 폴더')).toBeDefined();
    });

    fireEvent.click(screen.getByText('새 폴더'));

    await waitFor(() => {
      expect(screen.getByLabelText('폴더 이름')).toBeDefined();
    });

    fireEvent.change(screen.getByLabelText('폴더 이름'), { target: { value: '회계 문서' } });
    fireEvent.change(screen.getByLabelText('폴더 경로'), { target: { value: '/finance' } });

    fireEvent.click(screen.getByText('폴더 생성'));

    await waitFor(() => {
      expect(capturedMethod).toBe('POST');
    });

    const headers = new Headers(capturedHeaders);
    expect(headers.get('idempotency-key')).toBeTruthy();
  });
});
