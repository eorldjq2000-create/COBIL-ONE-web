// @vitest-environment jsdom
import React from 'react';
import { render, screen, waitFor, cleanup, fireEvent } from '@testing-library/react';
import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest';
import { setAuthProviderForTest } from '@/lib/v2/auth';
import { fakeAuth, jsonResponse } from '@/lib/v2/__tests__/fixtures';
import * as realtimeModule from '@/lib/v2/realtime';
import DashboardCalendar from '@/components/DashboardCalendar';
import AlarmCenter from '@/components/AlarmCenter';
import CollaborationV2Provider from '@/components/collaboration/CollaborationV2Provider';

vi.mock('@/contexts/LanguageContext', () => ({ useLanguage: () => ({ t: (k: string) => k, lang: 'ko' }) }));
vi.mock('@/contexts/AuthContext', () => ({
  useAuth: () => ({
    appUser: { uid: '22222222-2222-4222-8222-222222222222', role: 'master', company_code: 'COMP', planType: 'PRO_BUSINESS' },
    currentViewBranchId: null,
  }),
}));
vi.mock('@/contexts/FeatureFlagContext', () => ({ useFeatureFlags: () => ({ isDemoMode: false }) }));
vi.mock('@/hooks/useLocalizedRouter', () => ({
  useLocalizedRouter: () => ({ push: vi.fn(), replace: vi.fn(), back: vi.fn() }),
}));
vi.mock('sonner', () => ({ toast: { success: vi.fn(), error: vi.fn() } }));

const COMPANY_ID = '11111111-1111-4111-8111-111111111111';
const MEMBER_ID = '22222222-2222-4222-8222-222222222222';
const meResponse = () => jsonResponse({
  memberships: [{ companyId: COMPANY_ID, memberId: MEMBER_ID, status: 'ACTIVE', validFrom: '2020-01-01', validTo: null }],
});

describe('DashboardCalendar & AlarmCenter v2 UI', () => {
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

  it('(a) DashboardCalendar 일정 제목·날짜 입력 후 저장 시 calendar-events POST 발송 및 기본 색상 거부 방지', async () => {
    let capturedMethod = '';
    let capturedBody: any = null;
    let capturedHeaders: HeadersInit | undefined;

    fetchMock.mockImplementation(async (input, init) => {
      const url = String(input);
      if (url.includes('/api/v2/me')) return meResponse();
      if (url.includes('/api/v2/r/calendar-events')) {
        if (init?.method === 'POST') {
          capturedMethod = init.method;
          capturedHeaders = init.headers;
          capturedBody = JSON.parse(String(init.body));
          return jsonResponse({ id: '33333333-3333-4333-8333-333333333333', row_version: 1 });
        }
        return jsonResponse({ rows: [], limit: 200, offset: 0 });
      }
      return jsonResponse({});
    });

    render(<CollaborationV2Provider><DashboardCalendar /></CollaborationV2Provider>);

    await waitFor(() => { expect(screen.getByText('내 캘린더')).toBeDefined(); });
    fireEvent.click(screen.getByText('15'));
    await waitFor(() => { expect(screen.getByPlaceholderText('일정 제목')).toBeDefined(); });

    fireEvent.change(screen.getByPlaceholderText('일정 제목'), { target: { value: '전사 주간 회의' } });
    fireEvent.click(screen.getByText('추가하기'));

    await waitFor(() => { expect(capturedMethod).toBe('POST'); });
    expect(capturedBody.title).toBe('전사 주간 회의');
    expect(capturedBody.starts_at).toContain('T00:00:00+09:00');
    expect(capturedBody.visibility).toBe('COMPANY');
    const headers = new Headers(capturedHeaders);
    expect(headers.get('idempotency-key')).toBeTruthy();
  });

  it('(b) organizer_id 가 현재 사용자 member id 인 일정만 내 일정 탭에 표출', async () => {
    fetchMock.mockImplementation(async (input) => {
      const url = String(input);
      if (url.includes('/api/v2/me')) return meResponse();
      if (url.includes('/api/v2/r/calendar-events')) {
        return jsonResponse({
          rows: [
            {
              id: 'c1111111-1111-4111-8111-111111111111', organizer_id: MEMBER_ID, title: '내 전용 일정',
              starts_at: '2026-11-15T09:00:00+09:00', ends_at: '2026-11-15T10:00:00+09:00',
              visibility: 'COMPANY', status: 'CONFIRMED', row_version: 1,
            },
            {
              id: 'c2222222-2222-4222-8222-222222222222', organizer_id: '99999999-9999-4999-8999-999999999999',
              title: '타인 등록 일정', starts_at: '2026-11-15T11:00:00+09:00',
              ends_at: '2026-11-15T12:00:00+09:00', visibility: 'COMPANY', status: 'CONFIRMED', row_version: 1,
            },
          ],
          limit: 200, offset: 0,
        });
      }
      return jsonResponse({});
    });

    render(<CollaborationV2Provider><DashboardCalendar /></CollaborationV2Provider>);
    await waitFor(() => { expect(screen.getByText('내 전용 일정')).toBeDefined(); });
    expect(screen.queryByText('타인 등록 일정')).toBeNull();
  });

  it('(c) AlarmCenter 알림 클릭 시 v2 notification-inboxes 읽음 요청 발송 및 옛 /api 0건', async () => {
    let legacyCallCount = 0;
    let v2PatchCount = 0;
    let patchHeaders: HeadersInit | undefined;

    fetchMock.mockImplementation(async (input, init) => {
      const url = String(input);
      if (url.includes('/api/inventory/alarms')) { legacyCallCount++; return jsonResponse({}); }
      if (url.includes('/api/v2/me')) return meResponse();
      if (url.includes('/api/v2/r/notification-inboxes/33333333-3333-4333-8333-333333333333') && init?.method === 'PATCH') {
        v2PatchCount++;
        patchHeaders = init.headers;
        return jsonResponse({ id: '33333333-3333-4333-8333-333333333333', is_read: true, row_version: 2 });
      }
      if (url.includes('/api/v2/r/notification-inboxes')) {
        return jsonResponse({
          rows: [{
            id: '33333333-3333-4333-8333-333333333333', recipient_member_id: MEMBER_ID,
            title: '주문 접수 알림', body: '새 주문이 등록되었습니다.', notification_type: 'ORDER',
            priority: 'HIGH', action_url: null, is_read: false, occurred_at: '2026-11-08T10:00:00Z', row_version: 1,
          }],
          limit: 200, offset: 0,
        });
      }
      if (url.includes('/api/v2/r/system-notices')) return jsonResponse({ rows: [], limit: 200, offset: 0 });
      return jsonResponse({});
    });

    render(<CollaborationV2Provider><AlarmCenter /></CollaborationV2Provider>);
    await waitFor(() => { expect(screen.getByLabelText('알림 센터 열기')).toBeDefined(); });
    fireEvent.click(screen.getByLabelText('알림 센터 열기'));
    await waitFor(() => { expect(screen.getByText('주문 접수 알림')).toBeDefined(); });

    fireEvent.click(screen.getByText('주문 접수 알림'));
    await waitFor(() => { expect(v2PatchCount).toBe(1); });

    const clearBtn = screen.getByText('전체 읽음');
    fireEvent.click(clearBtn);

    expect(legacyCallCount).toBe(0);
    const headers = new Headers(patchHeaders);
    expect(headers.get('idempotency-key')).toBeTruthy();
  });

  it('(d) occurred_at 이 서로 다른 알림 2건 최신순 정렬', async () => {
    fetchMock.mockImplementation(async (input) => {
      const url = String(input);
      if (url.includes('/api/v2/me')) return meResponse();
      if (url.includes('/api/v2/r/notification-inboxes')) {
        return jsonResponse({
          rows: [
            {
              id: 'a1111111-1111-4111-8111-111111111111', recipient_member_id: MEMBER_ID,
              title: '과거 알림', body: '오전 8시', notification_type: 'SYS', priority: 'NORMAL',
              action_url: null, is_read: false, occurred_at: '2026-11-08T08:00:00Z', row_version: 1,
            },
            {
              id: 'a2222222-2222-4222-8222-222222222222', recipient_member_id: MEMBER_ID,
              title: '최신 알림', body: '오전 11시', notification_type: 'SYS', priority: 'HIGH',
              action_url: null, is_read: false, occurred_at: '2026-11-08T11:00:00Z', row_version: 1,
            },
          ],
          limit: 200, offset: 0,
        });
      }
      if (url.includes('/api/v2/r/system-notices')) return jsonResponse({ rows: [], limit: 200, offset: 0 });
      return jsonResponse({});
    });

    render(<CollaborationV2Provider><AlarmCenter /></CollaborationV2Provider>);
    await waitFor(() => { expect(screen.getByLabelText('알림 센터 열기')).toBeDefined(); });
    fireEvent.click(screen.getByLabelText('알림 센터 열기'));
    await waitFor(() => {
      expect(screen.getByText('최신 알림')).toBeDefined();
      expect(screen.getByText('과거 알림')).toBeDefined();
    });

    const strongTags = screen.getAllByRole('strong');
    const titles = strongTags.map(el => el.textContent);
    expect(titles.indexOf('최신 알림')).toBeLessThan(titles.indexOf('과거 알림'));
  });
});
