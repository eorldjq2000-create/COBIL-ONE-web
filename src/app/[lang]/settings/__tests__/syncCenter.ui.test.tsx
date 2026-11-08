import React from 'react';
import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest';
import { render, screen, fireEvent, waitFor, cleanup } from '@testing-library/react';
import SyncCenterContent from '../sync-center/components/SyncCenterContent';
import { executeV2Flush } from '@/hooks/offline-sync/flushHelpers';
import { processFlush } from '@/hooks/offline-sync/processFlush';
import type { PendingAction } from '@/hooks/offline-sync/types';

vi.mock('@/contexts/LanguageContext', () => ({
  useLanguage: () => ({ t: (str: string) => str }),
}));

const mockContext = {
  pendingQueue: [] as PendingAction[],
  pendingQueueCount: 0,
  isOnline: true,
  flushQueue: vi.fn(),
};

vi.mock('@/contexts/OfflineSyncQueueContext', () => ({
  useOfflineSyncQueueContext: () => mockContext,
}));

vi.mock('@/lib/v2/auth', () => ({
  getAccessToken: vi.fn(async () => 'test-token'),
}));

vi.mock('sonner', () => ({
  toast: { success: vi.fn(), error: vi.fn(), info: vi.fn(), warning: vi.fn() },
}));

const TEST_USER = '22222222-2222-4222-8222-222222222222';
const TEST_COMPANY = '33333333-3333-4333-8333-333333333333';

let mockQueueStorage: PendingAction[] = [];
vi.mock('idb-keyval', () => ({
  get: vi.fn(async (key: string) => (key === 'cobil_offline_sync_queue' ? [] : mockQueueStorage)),
  set: vi.fn(async (_key: string, val: any) => { mockQueueStorage = val; }),
}));

describe('SyncCenter UI & Offline Queue Idempotency Tests', () => {
  beforeEach(() => {
    vi.clearAllMocks();
    mockQueueStorage = [];
  });

  afterEach(() => {
    cleanup();
  });

  it('409 충돌이 발생한 큐 항목에 대해 충돌(409) 배지가 화면에 표시된다', () => {
    mockContext.pendingQueue = [
      {
        id: 'action-uuid-1',
        idempotency_key: 'idempotency-key-original-1',
        type: 'CREATE',
        collectionName: 'journal-entries',
        data: { amount: 1000 },
        timestamp: Date.now(),
        conflict: true,
        conflictError: '동일 키로 이미 다른 데이터가 존재합니다 (409)',
      },
    ];
    mockContext.pendingQueueCount = 1;

    render(<SyncCenterContent />);

    expect(screen.getByText('충돌 (409)')).toBeDefined();
    expect(screen.getByText('동일 키로 이미 다른 데이터가 존재합니다 (409)')).toBeDefined();
    expect(screen.getByTestId('conflict-badge')).toBeDefined();
  });

  it('수동 동기화 버튼 클릭 시 flushQueue가 트리거된다', () => {
    mockContext.pendingQueueCount = 1;
    mockContext.isOnline = true;

    render(<SyncCenterContent />);

    const button = screen.getByRole('button', { name: /수동 동기화/i });
    expect(button).toBeDefined();
    fireEvent.click(button);
    expect(mockContext.flushQueue).toHaveBeenCalledTimes(1);
  });

  it('오프라인 큐 재전송 시 처음 만든 Idempotency-Key를 그대로 사용해 /api/v2/r/<자원>으로 보낸다', async () => {
    const originalKey = 'permanent-idempotency-key-001';
    const fetchSpy = vi.fn().mockResolvedValue({
      ok: true,
      json: async () => ({ id: 'tx_success_1' }),
    });
    global.fetch = fetchSpy as any;

    const action: PendingAction = {
      id: originalKey,
      idempotency_key: originalKey,
      type: 'CREATE',
      collectionName: 'journal-entries',
      data: { description: '오프라인 전표' },
      timestamp: Date.now(),
      authUserId: TEST_USER,
      companyId: TEST_COMPANY,
    };

    const resId = await executeV2Flush(action, action.data);
    expect(resId).toBe('tx_success_1');

    expect(fetchSpy).toHaveBeenCalledTimes(1);
    const [path, init] = fetchSpy.mock.calls[0];
    expect(path).toBe('/api/v2/r/journal-entries');
    expect(init.method).toBe('POST');
    expect(init.headers['Idempotency-Key']).toBe(originalKey);
  });

  it('409 충돌(Conflict) 응답 시 실패 항목을 큐에 남기고 conflict 플래그를 세팅한다', async () => {
    const originalKey = 'conflict-key-999';
    global.fetch = vi.fn().mockResolvedValue({
      ok: false,
      status: 409,
      json: async () => ({ error: { code: 'CONFLICT', message: 'Payload mismatch for same key' } }),
    }) as any;

    const action: PendingAction = {
      id: originalKey,
      idempotency_key: originalKey,
      type: 'CREATE',
      collectionName: 'journal-entries',
      data: { description: '충돌 전표' },
      timestamp: Date.now(),
      authUserId: TEST_USER,
      companyId: TEST_COMPANY,
    };

    mockQueueStorage = [action];
    let capturedQueue: PendingAction[] = [];
    const setPendingQueue = vi.fn((q: PendingAction[]) => { capturedQueue = q; });

    await processFlush(setPendingQueue, { authUserId: TEST_USER, companyId: TEST_COMPANY });

    await waitFor(() => {
      expect(capturedQueue.length).toBe(1);
      expect(capturedQueue[0].idempotency_key).toBe(originalKey);
      expect(capturedQueue[0].conflict).toBe(true);
      expect(capturedQueue[0].conflictError).toContain('409');
    });
  });

  it('토큰 없을 때 재전송 안 하고 데이터 보존', async () => {
    const { getAccessToken } = await import('@/lib/v2/auth');
    vi.mocked(getAccessToken).mockResolvedValueOnce(null as any);
    const fetchSpy = vi.fn();
    global.fetch = fetchSpy as any;
    const action: PendingAction = {
      id: 'no-token-key',
      idempotency_key: 'no-token-key',
      type: 'CREATE',
      collectionName: 'journal-entries',
      data: { description: '토큰 없는 전표' },
      timestamp: Date.now(),
      authUserId: TEST_USER,
      companyId: TEST_COMPANY,
    };
    mockQueueStorage = [action];
    const setPendingQueue = vi.fn();
    await processFlush(setPendingQueue, { authUserId: TEST_USER, companyId: TEST_COMPANY });
    expect(fetchSpy).toHaveBeenCalledTimes(0);
    expect(mockQueueStorage).toHaveLength(1);
    expect(setPendingQueue).not.toHaveBeenCalled();
  });
});
