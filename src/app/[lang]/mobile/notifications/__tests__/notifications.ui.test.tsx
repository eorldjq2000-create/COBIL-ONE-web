// @vitest-environment jsdom
import React from 'react';
import { render, screen, waitFor, cleanup, fireEvent } from '@testing-library/react';
import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest';
import { setAuthProviderForTest } from '@/lib/v2/auth';
import { fakeAuth, jsonResponse } from '@/lib/v2/__tests__/fixtures';
import * as realtimeHook from '@/hooks/v2/useV2Realtime';
import * as realtimeModule from '@/lib/v2/realtime';
import MobileNotificationsContent from '../components/MobileNotificationsContent';

vi.mock('@/contexts/LanguageContext', () => ({
  useLanguage: () => ({ t: (k: string) => k, lang: 'ko' }),
}));

vi.mock('next/navigation', () => ({
  useRouter: () => ({ back: vi.fn(), push: vi.fn() }),
}));

vi.mock('@/contexts/AuthContext', () => ({
  useAuth: () => ({
    appUser: { uid: '22222222-2222-4222-8222-222222222222', role: 'admin', company_code: 'COMP' },
    currentViewBranchId: null,
  }),
}));

describe('Mobile Notifications UI (v2)', () => {
  const fetchMock = vi.fn<typeof fetch>();
  let restoreAuth: () => void;
  let subscribeSpy: ReturnType<typeof vi.spyOn>;
  let realtimeHookSpy: ReturnType<typeof vi.spyOn>;

  beforeEach(() => {
    restoreAuth = setAuthProviderForTest(fakeAuth().provider);
    fetchMock.mockReset();
    vi.stubGlobal('fetch', fetchMock);
    subscribeSpy = vi.spyOn(realtimeModule, 'subscribeCompanyChanges').mockImplementation(() => () => {});
    realtimeHookSpy = vi.spyOn(realtimeHook, 'useV2Realtime');
  });

  afterEach(() => {
    cleanup();
    realtimeHookSpy.mockRestore();
    subscribeSpy.mockRestore();
    restoreAuth();
    vi.unstubAllGlobals();
  });

  it('알림 목록 렌더링, notification_inbox 실시간 구독, 지어낸 열 배제 단언', async () => {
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
      if (url.includes('/api/v2/r/notification-inboxes')) {
        return jsonResponse({
          rows: [{
            id: '33333333-3333-4333-8333-333333333333',
            recipient_member_id: '22222222-2222-4222-8222-222222222222',
            title: '결재 승인 완료',
            body: '지출결의서가 최종 승인되었습니다.',
            notification_type: 'APPROVAL',
            priority: 'HIGH',
            action_url: '/ko/approval/docs',
            is_read: false,
            occurred_at: '2026-11-08T09:30:00Z',
            row_version: 1,
            phantom_noti_prop: 'PHANTOM_NOTI_VAL',
          }],
          limit: 200, offset: 0,
        });
      }
      return jsonResponse({});
    });

    render(<MobileNotificationsContent />);

    await waitFor(() => {
      expect(screen.getByText('결재 승인 완료')).toBeDefined();
      expect(screen.getByText('지출결의서가 최종 승인되었습니다.')).toBeDefined();
    });

    // 지어낸 열 배제 단언
    expect(screen.queryByText('PHANTOM_NOTI_VAL')).toBeNull();

    // PLAN.md 명시: 실시간 구독 키는 snake notification_inbox 여야 함
    expect(realtimeHookSpy).toHaveBeenCalledWith(
      '11111111-1111-4111-8111-111111111111',
      ['notification_inbox'],
      expect.any(Function)
    );
  });

  it('알림 클릭 시 Idempotency-Key와 함께 읽음 처리 PATCH 요청 발송', async () => {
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
      if (url.includes('/api/v2/r/notification-inboxes/33333333-3333-4333-8333-333333333333')) {
        capturedMethod = init?.method ?? '';
        capturedHeaders = init?.headers;
        return jsonResponse({
          id: '33333333-3333-4333-8333-333333333333',
          is_read: true,
          row_version: 2,
        });
      }
      if (url.includes('/api/v2/r/notification-inboxes')) {
        return jsonResponse({
          rows: [{
            id: '33333333-3333-4333-8333-333333333333',
            recipient_member_id: '22222222-2222-4222-8222-222222222222',
            title: '읽기 테스트 알림',
            body: '클릭하면 읽음으로 바뀝니다.',
            notification_type: 'SYSTEM',
            priority: 'NORMAL',
            action_url: null,
            is_read: false,
            occurred_at: '2026-11-08T09:30:00Z',
            row_version: 1,
          }],
          limit: 200, offset: 0,
        });
      }
      return jsonResponse({});
    });

    render(<MobileNotificationsContent />);

    await waitFor(() => {
      expect(screen.getByText('읽기 테스트 알림')).toBeDefined();
    });

    fireEvent.click(screen.getByText('읽기 테스트 알림'));

    await waitFor(() => {
      expect(capturedMethod).toBe('PATCH');
    });

    const headers = new Headers(capturedHeaders);
    expect(headers.get('idempotency-key')).toBeTruthy();
  });
});
