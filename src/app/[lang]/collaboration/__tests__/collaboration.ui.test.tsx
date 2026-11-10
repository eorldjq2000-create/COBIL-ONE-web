// @vitest-environment jsdom
import React from 'react';
import { render, screen, waitFor, cleanup, fireEvent } from '@testing-library/react';
import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest';
import { setAuthProviderForTest } from '@/lib/v2/auth';
import { fakeAuth, jsonResponse } from '@/lib/v2/__tests__/fixtures';
import * as realtimeModule from '@/lib/v2/realtime';
import { toast } from 'sonner';
import CollaborationContent from '../components/CollaborationContent';

vi.mock('@/contexts/LanguageContext', () => ({ useLanguage: () => ({ t: (k: string) => k, lang: 'ko' }) }));
vi.mock('next/navigation', () => ({
  useRouter: () => ({ push: vi.fn(), replace: vi.fn(), back: vi.fn() }),
  useSearchParams: () => new URLSearchParams('tab=tasks'),
  useParams: () => ({ lang: 'ko' }),
}));
vi.mock('@/components/SubscriptionGuard', () => ({ default: ({ children }: { children: React.ReactNode }) => <>{children}</> }));
vi.mock('@/components/common/SnapScrollContainer', () => ({ default: ({ children }: { children: React.ReactNode }) => <div>{children}</div> }));
vi.mock('@/components/common/ModalPortal', () => ({ default: ({ children }: { children: React.ReactNode }) => <div data-portal="true">{children}</div> }));
vi.mock('@/contexts/AuthContext', () => ({
  useAuth: () => ({ appUser: { uid: '22222222-2222-4222-8222-222222222222', role: 'admin', company_code: 'COMP' }, currentViewBranchId: null }),
}));

const meResponse = () => jsonResponse({
  memberships: [{ companyId: '11111111-1111-4111-8111-111111111111', memberId: '22222222-2222-4222-8222-222222222222', status: 'ACTIVE', validFrom: '2020-01-01', validTo: null }],
});

describe('Collaboration UI (v2)', () => {
  const fetchMock = vi.fn<typeof fetch>();
  let restoreAuth: () => void;
  let subscribeSpy: ReturnType<typeof vi.spyOn>;

  beforeEach(() => {
    restoreAuth = setAuthProviderForTest(fakeAuth().provider);
    fetchMock.mockReset();
    vi.stubGlobal('fetch', fetchMock);
    subscribeSpy = vi.spyOn(realtimeModule, 'subscribeCompanyChanges').mockImplementation(() => () => {});
  });
  afterEach(() => { cleanup(); subscribeSpy.mockRestore(); restoreAuth(); vi.unstubAllGlobals(); });

  it('협업 태스크 및 캘린더 일정 렌더링, 지어낸 열 배제 단언', async () => {
    fetchMock.mockImplementation(async (input) => {
      const url = String(input);
      if (url.includes('/api/v2/me')) return meResponse();
      if (url.includes('/api/v2/r/employees')) {
        return jsonResponse({
          rows: [{ id: 'e1', member_id: '22222222-2222-4222-8222-222222222222', name: '김철수' }],
          limit: 200, offset: 0,
        });
      }
      if (url.includes('/api/v2/r/collaboration-tasks')) {
        return jsonResponse({
          rows: [{
            id: '33333333-3333-4333-8333-333333333333',
            title: '협업 대시보드 2차 릴리즈',
            assignee_id: '22222222-2222-4222-8222-222222222222',
            due_date: '2026-11-30',
            status: 'TODO',
            created_at: '2026-11-08T09:00:00Z',
            phantom_collab_prop: 'PHANTOM_COLLAB_VAL',
          }],
          limit: 200, offset: 0,
        });
      }
      if (url.includes('/api/v2/r/calendar-events')) {
        return jsonResponse({
          rows: [{
            id: '44444444-4444-4444-8444-444444444444',
            organizer_id: '22222222-2222-4222-8222-222222222222',
            title: '전사 주간 회의',
            starts_at: '2026-11-09T09:00:00+09:00',
            ends_at: '2026-11-09T10:00:00+09:00',
            visibility: 'COMPANY',
            status: 'CONFIRMED',
            created_at: '2026-11-08T09:00:00Z',
            row_version: 1,
          }],
          limit: 200, offset: 0,
        });
      }
      return jsonResponse({});
    });

    render(<CollaborationContent />);

    await waitFor(() => {
      expect(screen.getByText('협업 대시보드 2차 릴리즈')).toBeDefined();
      expect(screen.getAllByText(/김철수/).length).toBeGreaterThanOrEqual(1);
    });

    // 지어낸 열 배제 단언
    expect(screen.queryByText('PHANTOM_COLLAB_VAL')).toBeNull();
  });

  it('신규 태스크 추가 제출 시 Idempotency-Key와 함께 POST 요청 발송', async () => {
    let capturedMethod = '';
    let capturedHeaders: HeadersInit | undefined;

    fetchMock.mockImplementation(async (input, init) => {
      const url = String(input);
      if (url.includes('/api/v2/me')) return meResponse();
      if (url.includes('/api/v2/r/employees')) return jsonResponse({ rows: [], limit: 200, offset: 0 });
      if (url.includes('/api/v2/r/collaboration-tasks')) {
        if (init?.method === 'POST') {
          capturedMethod = init.method;
          capturedHeaders = init.headers;
          return jsonResponse({ id: '55555555-5555-4555-8555-555555555555', status: 'TODO', row_version: 1 });
        }
        return jsonResponse({ rows: [], limit: 200, offset: 0 });
      }
      if (url.includes('/api/v2/r/calendar-events')) return jsonResponse({ rows: [], limit: 200, offset: 0 });
      return jsonResponse({});
    });

    render(<CollaborationContent />);

    await waitFor(() => { expect(screen.getByText('Task 추가')).toBeDefined(); });
    fireEvent.click(screen.getByText('Task 추가'));
    await waitFor(() => { expect(screen.getByLabelText('Task 업무 제목')).toBeDefined(); });

    fireEvent.change(screen.getByLabelText('Task 업무 제목'), { target: { value: '새로운 협업 태스크' } });
    fireEvent.click(screen.getByText('등록하기'));

    await waitFor(() => { expect(capturedMethod).toBe('POST'); });
    const headers = new Headers(capturedHeaders);
    expect(headers.get('idempotency-key')).toBeTruthy();
  });

  it('Task 완료 처리 버튼 클릭 시 /api/v2/groupware/tasks/[id]/act 로 COMPLETE 요청 전송', async () => {
    let capturedActMethod = '';
    let capturedActBody: any = null;
    let capturedActHeaders: HeadersInit | undefined;

    fetchMock.mockImplementation(async (input, init) => {
      const url = String(input);
      if (url.includes('/api/v2/me')) return meResponse();
      if (url.includes('/api/v2/r/employees')) return jsonResponse({ rows: [], limit: 200, offset: 0 });
      if (url.includes('/api/v2/groupware/tasks/33333333-3333-4333-8333-333333333333/act')) {
        capturedActMethod = init?.method ?? '';
        capturedActHeaders = init?.headers;
        capturedActBody = init?.body ? JSON.parse(String(init.body)) : null;
        return jsonResponse({ id: '33333333-3333-4333-8333-333333333333', status: 'DONE' });
      }
      if (url.includes('/api/v2/r/collaboration-tasks')) {
        return jsonResponse({
          rows: [{
            id: '33333333-3333-4333-8333-333333333333', title: '협업 대시보드 2차 릴리즈',
            assignee_id: '22222222-2222-4222-8222-222222222222', due_date: '2026-11-30',
            status: 'TODO', created_at: '2026-11-08T09:00:00Z',
          }],
          limit: 200, offset: 0,
        });
      }
      if (url.includes('/api/v2/r/calendar-events')) return jsonResponse({ rows: [], limit: 200, offset: 0 });
      return jsonResponse({});
    });

    render(<CollaborationContent />);

    await waitFor(() => { expect(screen.getByText('완료 처리')).toBeDefined(); });
    fireEvent.click(screen.getByText('완료 처리'));

    await waitFor(() => { expect(capturedActMethod).toBe('POST'); });
    expect(capturedActBody?.action).toBe('COMPLETE');
    const headers = new Headers(capturedActHeaders);
    expect(headers.get('idempotency-key')).toBeTruthy();
  });

  it('완료 처리 재시도는 같은 Idempotency-Key 를 보낸다', async () => {
    const toastSpy = vi.spyOn(toast, 'error');
    const keys: string[] = [];
    let actCalls = 0;
    fetchMock.mockImplementation(async (input, init) => {
      const url = String(input);
      if (url.includes('/api/v2/me')) return meResponse();
      if (url.includes('/api/v2/r/employees')) return jsonResponse({ rows: [], limit: 200, offset: 0 });
      if (url.includes('/api/v2/groupware/tasks/33333333-3333-4333-8333-333333333333/act')) {
        const key = new Headers(init?.headers).get('idempotency-key');
        if (key) keys.push(key);
        return ++actCalls === 1 ? new Response(JSON.stringify({ error: 'x' }), { status: 500 }) : jsonResponse({ id: '33333333-3333-4333-8333-333333333333', status: 'DONE' });
      }
      if (url.includes('/api/v2/r/collaboration-tasks')) {
        return jsonResponse({ rows: [{ id: '33333333-3333-4333-8333-333333333333', title: '태스크', assignee_id: null, due_date: null, status: 'TODO', created_at: '2026-11-08' }], limit: 200, offset: 0 });
      }
      if (url.includes('/api/v2/r/calendar-events')) return jsonResponse({ rows: [], limit: 200, offset: 0 });
      return jsonResponse({});
    });
    render(<CollaborationContent />);
    await waitFor(() => { expect(screen.getByText('완료 처리')).toBeDefined(); });
    fireEvent.click(screen.getByText('완료 처리'));
    await waitFor(() => { expect(toastSpy).toHaveBeenCalled(); });
    fireEvent.click(screen.getByText('완료 처리'));
    await waitFor(() => { expect(keys).toHaveLength(2); });
    expect(keys[0]).toBeTruthy();
    expect(keys[1]).toBe(keys[0]);
    toastSpy.mockRestore();
  });
});
