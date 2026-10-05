import { describe, it, expect, vi, beforeEach } from 'vitest';
import { executeUniversalSync } from './syncExecutor';

vi.mock('firebase-admin/firestore', () => ({
  FieldValue: { serverTimestamp: () => 'MOCK_TIMESTAMP' },
}));

function createTestContext() {
  const store = new Map<string, any>();
  const opLog: Array<{ op: string; path: string; data?: any }> = [];

  const createDocRef = (path: string): any => ({
    id: path.split('/').pop()!,
    path,
    collection: (subCol: string) => ({
      doc: (subId?: string) => createDocRef(`${path}/${subCol}/${subId || 'AUTO_1'}`),
    }),
  });

  const mockTx: any = {
    get: vi.fn(async (ref: any) => {
      opLog.push({ op: 'get', path: ref.path });
      return { exists: store.has(ref.path), data: () => store.get(ref.path) };
    }),
    set: vi.fn((ref: any, data: any, opts?: any) => {
      opLog.push({ op: 'set', path: ref.path, data });
      store.set(ref.path, opts?.merge && store.has(ref.path) ? { ...store.get(ref.path), ...data } : data);
    }),
    update: vi.fn((ref: any, data: any) => {
      opLog.push({ op: 'update', path: ref.path, data });
      store.set(ref.path, { ...(store.get(ref.path) || {}), ...data });
    }),
    delete: vi.fn((ref: any) => {
      opLog.push({ op: 'delete', path: ref.path });
      store.delete(ref.path);
    }),
  };

  const db: any = {
    runTransaction: vi.fn(async (fn: any) => fn(mockTx)),
    collection: (col: string) => ({ doc: (id?: string) => createDocRef(`${col}/${id || 'AUTO_1'}`) }),
  };

  return { db, mockTx, store, opLog, createDocRef };
}

describe('syncExecutor.behavior2 - 멱등성, 부분실패, 트랜잭션 순서 검증', () => {
  let ctx: ReturnType<typeof createTestContext>;
  const baseParams = {
    cc: 'COMP_01', branch_code: 'BR_SEOUL', uid: 'USER_100',
    targetCollection: 'SalesOrders',
  };

  beforeEach(() => { ctx = createTestContext(); });

  it('온라인 멱등성: 5분 이내 중복 키 요청 시 Already processed 에러 throw 및 쓰기 0회', async () => {
    const ikeyRef = ctx.createDocRef('Companies/COMP_01/IdempotentKeys/KEY_DUP_ON');
    ctx.store.set(ikeyRef.path, {
      status: 'COMPLETED',
      id: 'SO_PREV',
      created_at: { toMillis: () => Date.now() - 60000 }, // 1분 전 생성
    });

    await expect(
      executeUniversalSync({
        ...baseParams, db: ctx.db, actionType: 'CREATE', data: { amount: 100 },
        idempotencyRef: ikeyRef, isOfflineSync: false,
      })
    ).rejects.toThrow('Already processed');

    expect(ctx.opLog.filter((o) => o.path.includes('SalesOrders'))).toHaveLength(0);
  });

  it('온라인 멱등성: 5분 초과 TTL 만료된 키는 재처리 허용', async () => {
    const ikeyRef = ctx.createDocRef('Companies/COMP_01/IdempotentKeys/KEY_EXPIRED');
    ctx.store.set(ikeyRef.path, {
      status: 'COMPLETED',
      id: 'SO_OLD',
      created_at: { toMillis: () => Date.now() - 360000 }, // 6분 전
    });

    const res = await executeUniversalSync({
      ...baseParams, db: ctx.db, actionType: 'CREATE', docId: 'SO_RETRY',
      data: { amount: 200 }, idempotencyRef: ikeyRef, isOfflineSync: false,
    });
    expect(res.success).toBe(true);
    expect(ctx.store.get('Companies/COMP_01/SalesOrders/SO_RETRY')).toBeDefined();
  });

  it('오프라인 멱등 충돌: status === PROCESSING 이면 PROCESSING_COLLISION 에러 및 쓰기 0회', async () => {
    const ikeyRef = ctx.createDocRef('Companies/COMP_01/IdempotentKeys/KEY_OFF_PROC');
    ctx.store.set(ikeyRef.path, { status: 'PROCESSING' });

    await expect(
      executeUniversalSync({
        ...baseParams, db: ctx.db, actionType: 'CREATE', data: { amount: 100 },
        idempotencyRef: ikeyRef, isOfflineSync: true,
      })
    ).rejects.toThrow('PROCESSING_COLLISION');

    expect(ctx.opLog.filter((o) => o.path.includes('SalesOrders'))).toHaveLength(0);
  });

  it('[결함 후보] 오프라인 바이패스: status === COMPLETED 여도 5분 TTL 점검 없이 재실행되어 중복 쓰기 발생', async () => {
    const ikeyRef = ctx.createDocRef('Companies/COMP_01/IdempotentKeys/KEY_OFF_DONE');
    ctx.store.set(ikeyRef.path, { status: 'COMPLETED', id: 'SO_OFF_DUP' });
    ctx.store.set('Companies/COMP_01/SalesOrders/SO_OFF_DUP', { amount: 100 });

    const res = await executeUniversalSync({
      ...baseParams, db: ctx.db, actionType: 'UPDATE', docId: 'SO_OFF_DUP',
      data: { amount: 999 }, idempotencyRef: ikeyRef, isOfflineSync: true,
    });
    expect(res.success).toBe(true);
    expect(ctx.store.get('Companies/COMP_01/SalesOrders/SO_OFF_DUP').amount).toBe(999);
  });

  it('[결함 후보] Firestore 트랜잭션 순서: UPDATE 실행 시 락 쓰기(set) 후 대상 문서 읽기(get) 발생 (Read-After-Write)', async () => {
    ctx.store.set('Companies/COMP_01/SalesOrders/SO_ORDER', { status: 'PENDING' });
    const ikeyRef = ctx.createDocRef('Companies/COMP_01/IdempotentKeys/KEY_SEQ');

    await executeUniversalSync({
      ...baseParams, db: ctx.db, actionType: 'UPDATE', docId: 'SO_ORDER',
      data: { status: 'CONFIRMED' }, idempotencyRef: ikeyRef, isOfflineSync: false,
    });

    const opNames = ctx.opLog.map((o) => `${o.op}:${o.path.split('/').slice(-2).join('/')}`);
    const firstWriteIdx = opNames.findIndex((name) => name.startsWith('set:'));
    const readAfterWriteIdx = opNames.findIndex((name, idx) => idx > firstWriteIdx && name.startsWith('get:'));

    expect(firstWriteIdx).toBeGreaterThanOrEqual(0);
    expect(readAfterWriteIdx).toBeGreaterThan(firstWriteIdx);
    expect(opNames[readAfterWriteIdx]).toBe('get:SalesOrders/SO_ORDER');
  });

  it('부분 실패 및 원자성: 트랜잭션 내부 실패 시 COMPLETED 상태 업데이트가 실행되지 않음', async () => {
    const ikeyRef = ctx.createDocRef('Companies/COMP_01/IdempotentKeys/KEY_FAIL');
    ctx.mockTx.update.mockImplementationOnce(() => {
      throw new Error('Firestore write quota exceeded');
    });

    await expect(
      executeUniversalSync({
        ...baseParams, db: ctx.db, actionType: 'UPDATE', docId: 'SO_FAIL',
        data: { test: true }, idempotencyRef: ikeyRef, isOfflineSync: false,
      })
    ).rejects.toThrow('Firestore write quota exceeded');

    const ikeyData = ctx.store.get(ikeyRef.path);
    expect(ikeyData?.status).not.toBe('COMPLETED');
  });
});
