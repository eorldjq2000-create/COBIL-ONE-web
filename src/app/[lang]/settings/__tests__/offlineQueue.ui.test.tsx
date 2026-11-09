import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest';
import { executeV2Flush } from '@/hooks/offline-sync/flushHelpers';
import { processFlush } from '@/hooks/offline-sync/processFlush';
import { moveToDLQ } from '@/hooks/offline-sync/moveToDLQ';
import type { PendingAction } from '@/hooks/offline-sync/types';

vi.mock('sonner', () => ({
  toast: { success: vi.fn(), error: vi.fn(), info: vi.fn() },
}));

vi.mock('@/hooks/offline-sync/moveToDLQ', () => ({
  moveToDLQ: vi.fn(async () => {}),
}));

vi.mock('@/lib/v2/auth', () => ({
  getAccessToken: vi.fn(async () => 'test-token'),
}));

const TEST_USER = '22222222-2222-4222-8222-222222222222';
const TEST_COMPANY = '33333333-3333-4333-8333-333333333333';

let mockQueueStorage: PendingAction[] = [];
vi.mock('idb-keyval', () => ({
  get: vi.fn(async (key: string) => (key === 'cobil_offline_sync_queue' ? [] : mockQueueStorage)),
  set: vi.fn(async (_k: string, v: any) => { mockQueueStorage = v; }),
}));

describe('Offline Queue v2 Compliance & Idempotency Tests', () => {
  beforeEach(() => {
    vi.clearAllMocks();
    mockQueueStorage = [];
  });

  afterEach(() => {
    vi.restoreAllMocks();
  });

  it('processFlush 실패(네트워크 오류) → 재호출 시 같은 Idempotency-Key 로 다시 보냄', async () => {
    const originalKey = 'stable-idempotency-key-network-retry';
    const action: PendingAction = {
      id: originalKey, idempotency_key: originalKey, type: 'CREATE', collectionName: 'journal-entries',
      data: { posting_date: '2026-11-08', description: '재시도 전표', idempotency_key: originalKey },
      timestamp: Date.now(), authUserId: TEST_USER, companyId: TEST_COMPANY,
    };

    mockQueueStorage = [action];
    let capturedQueue: PendingAction[] = [];
    const setPendingQueue = vi.fn((q: PendingAction[]) => { capturedQueue = q; });

    const fetchSpy = vi.fn()
      .mockRejectedValueOnce(new Error('Network error (Failed to fetch)'))
      .mockResolvedValueOnce({ ok: true, json: async () => ({ id: 'tx_retry_success' }) });
    global.fetch = fetchSpy as any;

    await processFlush(setPendingQueue, { authUserId: TEST_USER, companyId: TEST_COMPANY });
    expect(capturedQueue.length).toBe(1);
    expect(capturedQueue[0].idempotency_key).toBe(originalKey);
    expect(capturedQueue[0].retryCount).toBe(1);

    mockQueueStorage = capturedQueue;
    await processFlush(setPendingQueue, { authUserId: TEST_USER, companyId: TEST_COMPANY });

    expect(fetchSpy).toHaveBeenCalledTimes(2);
    expect(fetchSpy.mock.calls[0][1].headers['Idempotency-Key']).toBe(originalKey);
    expect(fetchSpy.mock.calls[1][1].headers['Idempotency-Key']).toBe(originalKey);
  });

  it('표에 없는 컬렉션은 DLQ 로 가고 fetch 0회', async () => {
    const fetchSpy = vi.fn();
    global.fetch = fetchSpy as any;

    const action: PendingAction = {
      id: 'unmapped-action-1', idempotency_key: 'unmapped-action-1', type: 'CREATE',
      collectionName: 'approvals', data: { title: '미지원 결재' }, timestamp: Date.now(),
      authUserId: TEST_USER, companyId: TEST_COMPANY,
    };

    mockQueueStorage = [action];
    await processFlush(vi.fn(), { authUserId: TEST_USER, companyId: TEST_COMPANY });

    expect(fetchSpy).toHaveBeenCalledTimes(0);
    expect(moveToDLQ).toHaveBeenCalledWith(action, expect.stringContaining('UNSUPPORTED_RESOURCE'));
  });

  it('PATCH 에 row_version 이 들어감 (허용 필드만 전송)', async () => {
    const fetchSpy = vi.fn().mockResolvedValue({
      ok: true, json: async () => ({ id: 'item_updated_1' }),
    });
    global.fetch = fetchSpy as any;

    const action: PendingAction = {
      id: 'update-item-action', idempotency_key: 'update-item-action', type: 'UPDATE', collectionName: 'items',
      docId: '11111111-1111-1111-1111-111111111111', row_version: 7,
      data: { name: '수정품목', tracking_type: 'LOT', extra_ghost: 'strip', num: 123 },
      timestamp: Date.now(), authUserId: TEST_USER, companyId: TEST_COMPANY,
    };

    mockQueueStorage = [action];
    await processFlush(vi.fn(), { authUserId: TEST_USER, companyId: TEST_COMPANY });

    expect(fetchSpy).toHaveBeenCalledTimes(1);
    const [path, init] = fetchSpy.mock.calls[0];
    expect(path).toBe('/api/v2/r/items/11111111-1111-1111-1111-111111111111');
    expect(init.method).toBe('PATCH');

    const body = JSON.parse(init.body);
    expect(body.row_version).toBe(7);
    expect(body.name).toBe('수정품목');
    expect(body.tracking_type).toBe('LOT');
    expect(body.extra_ghost).toBeUndefined();
    expect(body.num).toBeUndefined();
  });

  it('SET 이 PUT 으로 나가지 않음 (docId가 있으면 PATCH, 없으면 POST)', async () => {
    const fetchSpy = vi.fn().mockResolvedValue({
      ok: true, json: async () => ({ id: 'set_success' }),
    });
    global.fetch = fetchSpy as any;

    // Case 1: docId + row_version 있는 SET -> PATCH
    const setWithDocId: PendingAction = {
      id: 'set-doc', type: 'SET', collectionName: 'parties',
      docId: '22222222-2222-2222-2222-222222222222', row_version: 3,
      data: { legal_name: '코빌' }, timestamp: Date.now(), authUserId: TEST_USER, companyId: TEST_COMPANY,
    };
    await executeV2Flush(setWithDocId, setWithDocId.data);
    expect(fetchSpy).toHaveBeenCalledTimes(1);
    expect(fetchSpy.mock.calls[0][1].method).toBe('PATCH');
    expect(fetchSpy.mock.calls[0][1].method).not.toBe('PUT');

    // Case 2: docId 없는 SET -> POST
    const setNoDocId: PendingAction = {
      id: 'set-nodoc', type: 'SET', collectionName: 'items',
      data: { sku: 'SKU1', name: '품목1', base_uom_id: '33333333-3333-3333-3333-333333333333', tracking_type: 'NONE' },
      timestamp: Date.now(), authUserId: TEST_USER, companyId: TEST_COMPANY,
    };
    await executeV2Flush(setNoDocId, setNoDocId.data);
    expect(fetchSpy).toHaveBeenCalledTimes(2);
    expect(fetchSpy.mock.calls[1][1].method).toBe('POST');
    expect(fetchSpy.mock.calls[1][1].method).not.toBe('PUT');

    // Case 3: docId 있지만 row_version 없는 SET -> DLQ 직행 (fetch 0회)
    const setNoVersion: PendingAction = {
      id: 'set-no-ver', type: 'SET', collectionName: 'items',
      docId: '44444444-4444-4444-4444-444444444444', data: { name: '노버전' },
      timestamp: Date.now(), authUserId: TEST_USER, companyId: TEST_COMPANY,
    };
    mockQueueStorage = [setNoVersion];
    await processFlush(vi.fn(), { authUserId: TEST_USER, companyId: TEST_COMPANY });

    expect(fetchSpy).toHaveBeenCalledTimes(2);
    expect(moveToDLQ).toHaveBeenCalledWith(setNoVersion, expect.stringContaining('MISSING_ROW_VERSION'));
  });

  it('토큰 없을 때 재전송 안 하고 데이터 보존', async () => {
    const { getAccessToken } = await import('@/lib/v2/auth');
    vi.mocked(getAccessToken).mockResolvedValueOnce(null as any);
    const fetchSpy = vi.fn();
    global.fetch = fetchSpy as any;
    const action: PendingAction = {
      id: 'no-token-key', idempotency_key: 'no-token-key', type: 'CREATE',
      collectionName: 'journal-entries', data: { description: '토큰 없는 전표' },
      timestamp: Date.now(), authUserId: TEST_USER, companyId: TEST_COMPANY,
    };
    mockQueueStorage = [action];
    const setPendingQueue = vi.fn();
    await processFlush(setPendingQueue, { authUserId: TEST_USER, companyId: TEST_COMPANY });
    expect(fetchSpy).toHaveBeenCalledTimes(0);
    expect(mockQueueStorage).toHaveLength(1);
    expect(setPendingQueue).not.toHaveBeenCalled();
  });
});
