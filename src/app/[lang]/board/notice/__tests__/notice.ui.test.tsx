// @vitest-environment jsdom
import React from 'react';
import { render, screen, waitFor, cleanup, fireEvent } from '@testing-library/react';
import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest';
import { setAuthProviderForTest } from '@/lib/v2/auth';
import { fakeAuth, jsonResponse } from '@/lib/v2/__tests__/fixtures';
import * as realtimeModule from '@/lib/v2/realtime';
import NoticeBoardContent from '../components/NoticeBoardContent';
import CollaborationV2Provider from '@/components/collaboration/CollaborationV2Provider';

vi.mock('@/contexts/LanguageContext', () => ({
  useLanguage: () => ({ t: (k: string) => k, lang: 'ko' }),
}));

vi.mock('@/contexts/AuthContext', () => ({
  useAuth: () => ({
    appUser: { uid: '22222222-2222-4222-8222-222222222222', member_id: '22222222-2222-4222-8222-222222222222', role: 'admin', company_code: 'COMP' },
    currentViewBranchId: null,
  }),
}));

describe('Notice UI (v2)', () => {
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

  it('게시판 목록 조회 및 DRAFT vs PUBLISHED 규칙, 지어낸 열 배제 단언', async () => {
    fetchMock.mockImplementation(async (input) => {
      const url = String(input);
      if (url.includes('/api/v2/me')) {
        return jsonResponse({
          memberships: [{ companyId: '11111111-1111-4111-8111-111111111111', memberId: '22222222-2222-4222-8222-222222222222', status: 'ACTIVE', validFrom: '2020-01-01', validTo: null }],
        });
      }
      if (url.includes('/api/v2/r/employees')) {
        return jsonResponse({ rows: [{ id: 'e1', member_id: '22222222-2222-4222-8222-222222222222', name: '홍길동' }], limit: 200, offset: 0 });
      }
      if (url.includes('/api/v2/r/board-posts')) {
        return jsonResponse({
          rows: [
            { id: '33333333-3333-4333-8333-333333333333', board_id: '44444444-4444-4444-8444-444444444444', author_id: '22222222-2222-4222-8222-222222222222', title: '초안 공지사항', status: 'DRAFT', is_pinned: false, is_global: false, author_rank: '부장', published_at: null, created_at: '2026-11-08T09:00:00Z', row_version: 1, phantom_board_prop: 'PHANTOM_BOARD_VAL' },
            { id: '55555555-5555-4555-8555-555555555555', board_id: '44444444-4444-4444-8444-444444444444', author_id: '22222222-2222-4222-8222-222222222222', title: '게시된 공지사항', status: 'PUBLISHED', is_pinned: true, is_global: true, author_rank: '이사', published_at: '2026-11-08T10:00:00Z', created_at: '2026-11-08T08:00:00Z', row_version: 1 },
          ],
          limit: 200, offset: 0,
        });
      }
      return jsonResponse({});
    });

    render(
      <CollaborationV2Provider>
        <NoticeBoardContent />
      </CollaborationV2Provider>
    );

    await waitFor(() => {
      expect(screen.getByText('초안 공지사항')).toBeDefined();
      expect(screen.getByText('게시된 공지사항')).toBeDefined();
    });

    // 지어낸 열 배제 단언
    expect(screen.queryByText('PHANTOM_BOARD_VAL')).toBeNull();

    // DRAFT 상태에는 '제목·본문 수정' 버튼 존재
    expect(screen.getAllByText('제목·본문 수정').length).toBe(1);

    // 실시간 구독 검증
    expect(subscribeSpy).toHaveBeenCalled();
  });

  it('공지 고정 클릭 시 Idempotency-Key 헤더와 함께 PATCH 요청 발송', async () => {
    let capturedHeaders: HeadersInit | undefined;
    let capturedMethod = '';

    fetchMock.mockImplementation(async (input, init) => {
      const url = String(input);
      if (url.includes('/api/v2/me')) {
        return jsonResponse({
          memberships: [{ companyId: '11111111-1111-4111-8111-111111111111', memberId: '22222222-2222-4222-8222-222222222222', status: 'ACTIVE', validFrom: '2020-01-01', validTo: null }],
        });
      }
      if (url.includes('/api/v2/r/employees')) return jsonResponse({ rows: [], limit: 200, offset: 0 });
      if (url.includes('/api/v2/r/board-posts/33333333-3333-4333-8333-333333333333')) {
        capturedMethod = init?.method ?? '';
        capturedHeaders = init?.headers;
        return jsonResponse({ id: '33333333-3333-4333-8333-333333333333', row_version: 2 });
      }
      if (url.includes('/api/v2/r/board-posts')) {
        return jsonResponse({
          rows: [{ id: '33333333-3333-4333-8333-333333333333', board_id: '44444444-4444-4444-8444-444444444444', author_id: '22222222-2222-4222-8222-222222222222', title: '고정 테스트 공지', status: 'DRAFT', is_pinned: false, is_global: false, author_rank: '사원', published_at: null, created_at: '2026-11-08T09:00:00Z', row_version: 1 }],
          limit: 200, offset: 0,
        });
      }
      return jsonResponse({});
    });

    render(<CollaborationV2Provider><NoticeBoardContent /></CollaborationV2Provider>);
    await waitFor(() => { expect(screen.getByText('상단 고정')).toBeDefined(); });
    fireEvent.click(screen.getByText('상단 고정'));
    await waitFor(() => { expect(capturedMethod).toBe('PATCH'); });
    const headers = new Headers(capturedHeaders);
    expect(headers.get('idempotency-key')).toBeTruthy();
  });

  it('should load board posts from /api/v2/r/board-posts and create notice via v2', async () => {
    let listRes = { status: 0, body: {} as any };
    let createRes = { status: 0, body: {} as any };
    let capturedCreateHeaders: Headers | undefined;

    fetchMock.mockImplementation(async (input, init) => {
      const url = String(input);
      const method = init?.method ?? 'GET';
      const headers = new Headers(init?.headers);
      if (url.includes('/api/v2/me')) {
        return jsonResponse({
          memberships: [{ companyId: '11111111-1111-4111-8111-111111111111', memberId: '22222222-2222-4222-8222-222222222222', status: 'ACTIVE', validFrom: '2020-01-01', validTo: null }],
        });
      }
      if (headers.get('x-company-id') !== '11111111-1111-4111-8111-111111111111') {
        return jsonResponse({ error: 'FORBIDDEN' }, 403);
      }
      if (url.includes('/api/v2/r/employees')) return jsonResponse({ rows: [], limit: 200, offset: 0 });
      if (url.includes('/api/v2/r/boards')) {
        return jsonResponse({ rows: [{ id: '44444444-4444-4444-8444-444444444444', code: 'GENERAL', name: '일반 공지' }], limit: 200, offset: 0 });
      }
      if (url.includes('/api/v2/r/board-posts') && method === 'GET') {
        listRes = {
          status: 200,
          body: {
            rows: [{ id: '33333333-3333-4333-8333-333333333333', board_id: '44444444-4444-4444-8444-444444444444', author_id: '22222222-2222-4222-8222-222222222222', title: '초안 공지사항', status: 'DRAFT', is_pinned: false, is_global: false, author_rank: '부장', published_at: null, created_at: '2026-11-08T09:00:00Z', row_version: 1 }],
            limit: 200, offset: 0,
          },
        };
        return jsonResponse(listRes.body, listRes.status);
      }
      if (url.includes('/api/v2/r/board-posts') && method === 'POST') {
        capturedCreateHeaders = headers;
        const body = JSON.parse(String(init?.body || '{}'));
        createRes = {
          status: 201,
          body: {
            id: '66666666-6666-4666-8666-666666666666', board_id: body.board_id, author_id: body.author_id,
            title: body.title, body: body.body, is_pinned: body.is_pinned ?? false, is_global: body.is_global ?? false,
            author_rank: body.author_rank, published_at: null, created_at: '2026-11-08T10:00:00Z', row_version: 1,
          },
        };
        return jsonResponse(createRes.body, createRes.status);
      }
      return jsonResponse({});
    });

    render(<CollaborationV2Provider><NoticeBoardContent /></CollaborationV2Provider>);
    await waitFor(() => { expect(screen.getByText('사내 공지게시판')).toBeDefined(); });

    fireEvent.click(screen.getByText('공지 작성'));
    await waitFor(() => { expect(screen.getByText('새 공지사항 작성')).toBeDefined(); });

    fireEvent.change(screen.getByLabelText('게시판'), { target: { value: '44444444-4444-4444-8444-444444444444' } });
    fireEvent.change(screen.getByLabelText('제목'), { target: { value: '긴급 사내 공지' } });
    fireEvent.change(screen.getByLabelText('내용'), { target: { value: '긴급 공지 내용' } });

    fireEvent.click(screen.getByRole('button', { name: '저장' }));

    await waitFor(() => { expect(createRes.status).toBe(201); });
    expect(listRes.status).toBe(200);
    expect(createRes.status).toBe(201);
    expect(createRes.body.title).toBe('긴급 사내 공지');
    expect(createRes.body.is_pinned).toBe(false);
    expect(capturedCreateHeaders?.get('idempotency-key')).toBeTruthy();
  });
});
