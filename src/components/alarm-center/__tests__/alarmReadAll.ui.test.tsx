// @vitest-environment jsdom
import React from 'react';
import { cleanup, fireEvent, render, screen, waitFor } from '@testing-library/react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { toast } from 'sonner';
import { setAuthProviderForTest } from '@/lib/v2/auth';
import { fakeAuth, jsonResponse } from '@/lib/v2/__tests__/fixtures';
import AlarmCenter from '@/components/AlarmCenter';
import CollaborationV2Provider from '@/components/collaboration/CollaborationV2Provider';

vi.mock('@/contexts/LanguageContext', () => {
  const t = (key: string) => key;
  return { useLanguage: () => ({ t, lang: 'ko' }) };
});
vi.mock('@/contexts/AuthContext', () => ({
  useAuth: () => ({ appUser: { uid: '22222222-2222-4222-8222-222222222222', role: 'master', company_code: 'COMP' } }),
}));
vi.mock('@/hooks/v2/useV2Realtime', () => ({ useV2Realtime: () => null }));
vi.mock('@/hooks/useLocalizedRouter', () => ({ useLocalizedRouter: () => ({ push: vi.fn() }) }));
vi.mock('sonner', () => ({ toast: { success: vi.fn(), error: vi.fn() } }));

describe('AlarmCenter 전체 읽음 결과', () => {
  const fetchMock = vi.fn<typeof fetch>();
  let restoreAuth: () => void;
  beforeEach(() => {
    vi.clearAllMocks();
    restoreAuth = setAuthProviderForTest(fakeAuth().provider);
    vi.stubGlobal('fetch', fetchMock);
  });
  afterEach(() => { cleanup(); restoreAuth(); vi.unstubAllGlobals(); });

  it.each([true, false])('일부 실패=%s일 때 실제 쓰기 결과에 맞는 토스트만 표시한다', async partialFailure => {
    const memberId = '22222222-2222-4222-8222-222222222222';
    const ids = ['33333333-3333-4333-8333-333333333333', '44444444-4444-4444-8444-444444444444'];
    const read = new Set<string>();
    const writes: string[] = [];
    fetchMock.mockImplementation(async (input, init) => {
      const url = new URL(String(input), 'https://example.test');
      if (url.pathname === '/api/v2/me') return jsonResponse({ memberships: [{
        companyId: '11111111-1111-4111-8111-111111111111', memberId,
        status: 'ACTIVE', validFrom: '2020-01-01', validTo: null,
      }] });
      if (url.pathname.startsWith('/api/v2/r/notification-inboxes/') && init?.method === 'PATCH') {
        const id = url.pathname.split('/').at(-1)!;
        writes.push(id);
        expect(JSON.parse(String(init.body))).toEqual({ is_read: true, read_at: expect.any(String), row_version: 1 });
        expect(new Headers(init.headers).get('Idempotency-Key')).toBeTruthy();
        if (partialFailure && id === ids[1]) return jsonResponse({ code: 'VERSION_CONFLICT' }, 409);
        read.add(id);
        return jsonResponse({ id, is_read: true, row_version: 2 });
      }
      if (url.pathname === '/api/v2/r/notification-inboxes') return jsonResponse({
        rows: ids.map((id, index) => ({
          id, recipient_member_id: memberId, title: `검증 알림 ${index + 1}`, body: '알림 본문',
          notification_type: 'SYSTEM', priority: 'NORMAL', is_read: read.has(id),
          occurred_at: '2026-11-08T09:00:00Z', row_version: read.has(id) ? 2 : 1,
        })), limit: 200, offset: 0,
      });
      return jsonResponse({ rows: [], limit: 200, offset: 0 });
    });
    render(<CollaborationV2Provider><AlarmCenter /></CollaborationV2Provider>);
    await waitFor(() => expect(screen.getByText('검증 알림 2')).toBeDefined());
    fireEvent.click(screen.getByLabelText('알림 센터 열기'));
    fireEvent.click(screen.getByText('전체 읽음'));
    await waitFor(() => {
      if (partialFailure) expect(toast.error).toHaveBeenCalledWith('알림 확인 처리에 실패했습니다.');
      else expect(toast.success).toHaveBeenCalledWith('모든 알림을 확인 처리했습니다.');
    });
    expect(writes.sort()).toEqual([...ids].sort());
    if (partialFailure) expect(toast.success).not.toHaveBeenCalled();
    else expect(toast.error).not.toHaveBeenCalled();
  });
});
