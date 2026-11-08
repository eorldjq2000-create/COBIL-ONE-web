// @vitest-environment jsdom
import { describe, it, expect, vi, beforeEach } from 'vitest';
import { renderHook } from '@testing-library/react';
import { useAuth } from '@/contexts/AuthContext';
import { useNotificationInbox } from './useNotificationInbox';
import { useAlarmCenter } from './useAlarmCenter';

vi.mock('@/contexts/AuthContext', () => ({
  useAuth: vi.fn(),
}));

vi.mock('./useNotificationInbox', () => ({
  useNotificationInbox: vi.fn(),
}));

describe('useAlarmCenter (v2)', () => {
  beforeEach(() => {
    vi.clearAllMocks();
  });

  it('master 권한인 경우 hasPermission=true 및 알림 목록 반환', () => {
    vi.mocked(useAuth).mockReturnValue({
      appUser: { uid: 'u-1', role: 'master' },
    } as any);

    vi.mocked(useNotificationInbox).mockReturnValue({
      notifications: [{
        id: 'n-1',
        recipient_member_id: 'm-1',
        title: '신규 알림',
        body: '내용입니다',
        notification_type: 'SYSTEM',
        priority: 'NORMAL',
        is_read: false,
        occurred_at: '2026-11-08T00:00:00Z',
        row_version: 1,
      }],
      loading: false,
      saving: false,
      readOne: vi.fn(),
      readAll: vi.fn(),
      dismiss: vi.fn(),
      error: null,
      actionError: false,
      refetch: vi.fn(),
    });

    const { result } = renderHook(() => useAlarmCenter());
    expect(result.current.hasPermission).toBe(true);
    expect(result.current.alarms).toHaveLength(1);
    expect(result.current.alarms[0].message).toBe('신규 알림 · 내용입니다');
  });

  it('일반 사원은 hasPermission=false 및 alarms=[]', () => {
    vi.mocked(useAuth).mockReturnValue({
      appUser: { uid: 'u-2', role: 'staff', rank: '사원' },
    } as any);

    vi.mocked(useNotificationInbox).mockReturnValue({
      notifications: [{
        id: 'n-1',
        recipient_member_id: 'm-1',
        title: '신규 알림',
        body: '내용입니다',
        notification_type: 'SYSTEM',
        priority: 'NORMAL',
        is_read: false,
        occurred_at: '2026-11-08T00:00:00Z',
        row_version: 1,
      }],
      loading: false,
      saving: false,
      readOne: vi.fn(),
      readAll: vi.fn(),
      dismiss: vi.fn(),
      error: null,
      actionError: false,
      refetch: vi.fn(),
    });

    const { result } = renderHook(() => useAlarmCenter());
    expect(result.current.hasPermission).toBe(false);
    expect(result.current.alarms).toHaveLength(0);
  });
});
