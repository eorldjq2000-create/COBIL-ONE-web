import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { toast } from 'sonner';
import { processFlush } from '@/hooks/offline-sync/processFlush';
import { moveToDLQ } from '@/hooks/offline-sync/moveToDLQ';
import type { PendingAction } from '@/hooks/offline-sync/types';

const state = vi.hoisted(() => ({ queue: [] as PendingAction[] }));
vi.mock('idb-keyval', () => ({
  get: vi.fn(async (key: string) => (key === 'cobil_offline_sync_queue' ? [] : state.queue)),
  set: vi.fn(async (_key: string, queue: PendingAction[]) => { state.queue = queue; }),
}));
vi.mock('@/hooks/offline-sync/moveToDLQ', () => ({ moveToDLQ: vi.fn(async () => {}) }));
vi.mock('@/lib/firebase', () => ({ auth: { currentUser: null } }));
vi.mock('@/lib/v2/auth', () => ({ getAccessToken: vi.fn(async () => 'test-token') }));
vi.mock('sonner', () => ({ toast: { error: vi.fn(), success: vi.fn() } }));

const itemId = '11111111-1111-4111-8111-111111111111';
const TEST_USER = '22222222-2222-4222-8222-222222222222';
const TEST_COMPANY = '33333333-3333-4333-8333-333333333333';
const action = (): PendingAction => ({
  id: 'offline-item', idempotency_key: 'offline-stable-key', type: 'UPDATE', collectionName: 'items',
  docId: itemId, row_version: 2, data: { name: '수정품목' }, timestamp: Date.now(),
  authUserId: TEST_USER, companyId: TEST_COMPANY,
});

describe('Offline response integrity and conflict recovery', () => {
  const fetchMock = vi.fn<typeof fetch>();
  beforeEach(() => {
    vi.clearAllMocks();
    state.queue = [];
    vi.stubGlobal('fetch', fetchMock.mockReset());
    vi.spyOn(console, 'error').mockImplementation(() => {});
  });
  afterEach(() => { vi.restoreAllMocks(); vi.unstubAllGlobals(); });

  it.each([{}, { id: null }, { id: '' }, { id: ' ' }, { id: 42 }])('응답 ID가 유효하지 않으면 즉시 DLQ 및 임시 ID 치환 0회: %j', async response => {
    const parent = { ...action(), type: 'CREATE' as const, docId: undefined };
    const child = { ...action(), id: 'child', docId: `temp_${parent.id}` };
    state.queue = [parent, child];
    fetchMock.mockResolvedValue(new Response(JSON.stringify(response), { status: 201 }));
    const resolved = vi.fn();
    window.addEventListener('offline_sync_resolved', resolved);
    try {
      const updateQueue = vi.fn();
      await processFlush(updateQueue, { authUserId: TEST_USER, companyId: TEST_COMPANY });
      expect(fetchMock).toHaveBeenCalledTimes(1);
      expect(moveToDLQ).toHaveBeenCalledWith(parent, expect.stringContaining('MISSING_RESPONSE_ID'));
      expect(moveToDLQ).toHaveBeenCalledWith(child, expect.stringContaining('Orphaned'));
      expect(state.queue).toEqual([]);
      expect(updateQueue).toHaveBeenCalledWith([]);
      expect(child.docId).toBe(`temp_${parent.id}`);
      expect(resolved).not.toHaveBeenCalled();
      expect(toast.success).not.toHaveBeenCalled();
    } finally {
      window.removeEventListener('offline_sync_resolved', resolved);
    }
  });

  it('409 항목은 다음 flush의 PATCH·토스트를 생략하고 사용자가 해결한 뒤 재개한다', async () => {
    state.queue = [action()];
    fetchMock.mockResolvedValueOnce(new Response(JSON.stringify({
      error: { code: 'VERSION_CONFLICT', message: '버전 불일치' },
    }), { status: 409 }));
    await processFlush(vi.fn(), { authUserId: TEST_USER, companyId: TEST_COMPANY });
    expect(state.queue[0].conflict).toBe(true);
    expect(state.queue[0].conflictError).toContain('409');
    await processFlush(vi.fn(), { authUserId: TEST_USER, companyId: TEST_COMPANY });
    expect(fetchMock).toHaveBeenCalledTimes(1);
    expect(toast.error).toHaveBeenCalledTimes(1);
    expect(moveToDLQ).not.toHaveBeenCalled();
    expect(state.queue).toHaveLength(1);

    state.queue[0].conflict = false;
    state.queue[0].row_version = 3;
    fetchMock.mockResolvedValueOnce(new Response(JSON.stringify({ id: itemId, row_version: 4 })));
    await processFlush(vi.fn(), { authUserId: TEST_USER, companyId: TEST_COMPANY });
    expect(fetchMock).toHaveBeenCalledTimes(2);
    const [path, init] = fetchMock.mock.calls[1];
    expect(path).toBe(`/api/v2/r/items/${itemId}`);
    expect(init?.method).toBe('PATCH');
    expect(JSON.parse(String(init?.body))).toEqual({ name: '수정품목', row_version: 3 });
    expect(new Headers(init?.headers).get('Idempotency-Key')).toBe('offline-stable-key');
    expect(toast.error).toHaveBeenCalledTimes(1);
    expect(toast.success).toHaveBeenCalledTimes(1);
  });

  it('토큰 없을 때 재전송 안 하고 데이터 보존', async () => {
    const { getAccessToken } = await import('@/lib/v2/auth');
    vi.mocked(getAccessToken).mockResolvedValueOnce(null as any);
    state.queue = [action()];
    const updateQueue = vi.fn();
    await processFlush(updateQueue, { authUserId: TEST_USER, companyId: TEST_COMPANY });
    expect(fetchMock).toHaveBeenCalledTimes(0);
    expect(state.queue).toHaveLength(1);
    expect(updateQueue).not.toHaveBeenCalled();
  });
});
