// @vitest-environment jsdom
import React from 'react';
import { render, screen, waitFor, cleanup, fireEvent } from '@testing-library/react';
import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest';
import { setAuthProviderForTest } from '@/lib/v2/auth';
import { fakeAuth, jsonResponse } from '@/lib/v2/__tests__/fixtures';
import * as realtimeHook from '@/hooks/v2/useV2Realtime';
import AlarmItemList from '../AlarmItemList';
import CollaborationV2Provider from '@/components/collaboration/CollaborationV2Provider';

vi.mock('@/contexts/LanguageContext', () => ({
  useLanguage: () => ({ t: (k: string) => k, lang: 'ko' }),
}));

vi.mock('@/contexts/AuthContext', () => ({
  useAuth: () => ({
    appUser: { uid: '22222222-2222-4222-8222-222222222222', role: 'master', company_code: 'COMP' },
    currentViewBranchId: null,
  }),
}));

describe('AlarmCenter UI (v2)', () => {
  const fetchMock = vi.fn<typeof fetch>();
  let restoreAuth: () => void;
  let realtimeHookSpy: ReturnType<typeof vi.spyOn>;

  beforeEach(() => {
    restoreAuth = setAuthProviderForTest(fakeAuth().provider);
    fetchMock.mockReset();
    vi.stubGlobal('fetch', fetchMock);
    realtimeHookSpy = vi.spyOn(realtimeHook, 'useV2Realtime');
  });

  afterEach(() => {
    cleanup();
    realtimeHookSpy.mockRestore();
    restoreAuth();
    vi.unstubAllGlobals();
  });

  it('알림 목록 렌더링, 시스템 공지 렌더링, notification_inbox 실시간 구독, 지어낸 열 배제 단언', async () => {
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
            title: '신규 전자문서 도착',
            body: '표준계약서 양식이 배포되었습니다.',
            notification_type: 'DOC',
            priority: 'NORMAL',
            action_url: null,
            is_read: false,
            occurred_at: '2026-11-08T09:00:00Z',
            row_version: 1,
            phantom_alarm_prop: 'PHANTOM_ALARM_VAL',
          }],
          limit: 200, offset: 0,
        });
      }
      if (url.includes('/api/v2/r/system-notices')) {
        return jsonResponse({
          rows: [{
            id: '44444444-4444-4444-8444-444444444444',
            title: '정기 점검 안내',
            body: '일요일 02시부터 04시까지 점검이 진행됩니다.',
            severity: 'WARN',
            starts_at: '2026-11-01T00:00:00Z',
            ends_at: null,
            status: 'ACTIVE',
          }],
          limit: 200, offset: 0,
        });
      }
      return jsonResponse({});
    });

    render(
      <CollaborationV2Provider>
        <AlarmItemList alarms={[]} onReadAlarm={vi.fn()} onDismissAlarm={vi.fn()} />
      </CollaborationV2Provider>
    );

    await waitFor(() => {
      expect(screen.getByText('신규 전자문서 도착')).toBeDefined();
      expect(screen.getByText('정기 점검 안내')).toBeDefined();
    });

    // 지어낸 필드 방지 단언
    expect(screen.queryByText('PHANTOM_ALARM_VAL')).toBeNull();

    // 알림 실시간 키가 snake notification_inbox 인지 검증
    expect(realtimeHookSpy).toHaveBeenCalledWith(
      '11111111-1111-4111-8111-111111111111',
      ['notification_inbox'],
      expect.any(Function)
    );
  });

  it('알림 항목 클릭 시 Idempotency-Key 헤더와 함께 PATCH 요청 발송', async () => {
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
            title: '클릭 대상 알림',
            body: '내용입니다.',
            notification_type: 'SYSTEM',
            priority: 'NORMAL',
            action_url: null,
            is_read: false,
            occurred_at: '2026-11-08T09:00:00Z',
            row_version: 1,
          }],
          limit: 200, offset: 0,
        });
      }
      if (url.includes('/api/v2/r/system-notices')) {
        return jsonResponse({ rows: [], limit: 200, offset: 0 });
      }
      return jsonResponse({});
    });

    render(
      <CollaborationV2Provider>
        <AlarmItemList alarms={[]} onReadAlarm={vi.fn()} onDismissAlarm={vi.fn()} />
      </CollaborationV2Provider>
    );

    await waitFor(() => {
      expect(screen.getByText('클릭 대상 알림')).toBeDefined();
    });

    fireEvent.click(screen.getByText('클릭 대상 알림'));

    await waitFor(() => {
      expect(capturedMethod).toBe('PATCH');
    });

    const headers = new Headers(capturedHeaders);
    expect(headers.get('idempotency-key')).toBeTruthy();
  });
});
