import { describe, it, expect, vi, beforeEach } from 'vitest';
import { executeUniversalSync } from './syncExecutor';

vi.mock('firebase-admin/firestore', () => ({
  FieldValue: { serverTimestamp: () => 'MOCK_TIMESTAMP' },
}));

function createTestContext() {
  const store = new Map<string, any>();
  const writeOps: Array<{ type: string; path: string; data?: any }> = [];
  let hasWritten = false;

  const createDocRef = (path: string): any => ({
    id: path.split('/').pop()!,
    path,
    collection: (subCol: string) => ({
      doc: (subId?: string) => createDocRef(`${path}/${subCol}/${subId || 'AUTO_1'}`),
    }),
  });

  const mockTx: any = {
    get: vi.fn(async (ref: any) => {
      if (hasWritten) {
        throw new Error('Firestore transactions require all reads to be executed before all writes (reads after writes)');
      }
      return {
        exists: store.has(ref.path),
        data: () => store.get(ref.path),
      };
    }),
    set: vi.fn((ref: any, data: any, opts?: any) => {
      hasWritten = true;
      writeOps.push({ type: 'set', path: ref.path, data });
      store.set(ref.path, opts?.merge && store.has(ref.path) ? { ...store.get(ref.path), ...data } : data);
    }),
    update: vi.fn((ref: any, data: any) => {
      hasWritten = true;
      writeOps.push({ type: 'update', path: ref.path, data });
      store.set(ref.path, { ...(store.get(ref.path) || {}), ...data });
    }),
    delete: vi.fn((ref: any) => {
      hasWritten = true;
      writeOps.push({ type: 'delete', path: ref.path });
      store.delete(ref.path);
    }),
  };

  const db: any = {
    runTransaction: vi.fn(async (fn: any) => {
      hasWritten = false;
      return fn(mockTx);
    }),
    collection: (col: string) => ({ doc: (id?: string) => createDocRef(`${col}/${id || 'AUTO_1'}`) }),
  };

  return { db, mockTx, store, writeOps, createDocRef };
}

describe('syncExecutor.behavior - CRUD 정상 경로 및 입력 검증', () => {
  let ctx: ReturnType<typeof createTestContext>;
  const baseParams = {
    cc: 'COMP_01', branch_code: 'BR_SEOUL', uid: 'USER_100', name: '홍길동',
    position_name: '팀장', targetCollection: 'SalesOrders', isOfflineSync: false,
  };

  beforeEach(() => { ctx = createTestContext(); });

  it('CREATE (docId 없음): 자동 ID 발급, target 문서 생성, 감사로그 및 락 완료', async () => {
    const ikeyRef = ctx.createDocRef('Companies/COMP_01/IdempotentKeys/KEY_1');
    const result = await executeUniversalSync({
      ...baseParams, db: ctx.db, actionType: 'CREATE',
      data: { order_no: 'SO-001', amount: 50000 }, idempotencyRef: ikeyRef,
    });
    expect(result.success).toBe(true);
    expect(result.id).toBe('AUTO_1');
    expect(ctx.store.get('Companies/COMP_01/SalesOrders/AUTO_1')).toEqual({
      order_no: 'SO-001', amount: 50000, created_at: 'MOCK_TIMESTAMP', created_by: 'USER_100',
    });
    expect(ctx.store.get('Companies/COMP_01/IdempotentKeys/KEY_1').status).toBe('COMPLETED');
    expect(ctx.store.get('Companies/COMP_01/AuditLogs/AUTO_1').action).toBe('CREATE');
  });

  it('CREATE (docId 있음): 명시된 ID로 저장하고 생성자 메타데이터 주입', async () => {
    const ikeyRef = ctx.createDocRef('Companies/COMP_01/IdempotentKeys/KEY_2');
    const result = await executeUniversalSync({
      ...baseParams, db: ctx.db, actionType: 'CREATE', docId: 'SO_FIXED',
      data: { order_no: 'SO-099' }, idempotencyRef: ikeyRef,
    });
    expect(result.id).toBe('SO_FIXED');
    expect(ctx.store.get('Companies/COMP_01/SalesOrders/SO_FIXED').created_by).toBe('USER_100');
  });

  it('UPDATE: 기존 문서 읽기 후 갱신 및 감사로그에 beforeData/afterData 기록', async () => {
    ctx.store.set('Companies/COMP_01/SalesOrders/DOC_EXISTS', { order_no: 'OLD_SO', status: 'DRAFT' });
    const ikeyRef = ctx.createDocRef('Companies/COMP_01/IdempotentKeys/KEY_3');
    const result = await executeUniversalSync({
      ...baseParams, db: ctx.db, actionType: 'UPDATE', docId: 'DOC_EXISTS',
      data: { status: 'CONFIRMED' }, idempotencyRef: ikeyRef,
    });
    expect(result.success).toBe(true);
    expect(ctx.store.get('Companies/COMP_01/SalesOrders/DOC_EXISTS').status).toBe('CONFIRMED');
    const audit = ctx.store.get('Companies/COMP_01/AuditLogs/AUTO_1');
    expect(audit.action).toBe('UPDATE');
    expect(audit.beforeData).toEqual({ order_no: 'OLD_SO', status: 'DRAFT' });
    expect(audit.afterData).toEqual({ status: 'CONFIRMED' });
  });

  it('SET: merge: true 저장 및 문서 존재여부에 따른 감사로그 action 분기', async () => {
    const ikeyRef1 = ctx.createDocRef('Companies/COMP_01/IdempotentKeys/KEY_SET1');
    await executeUniversalSync({
      ...baseParams, db: ctx.db, actionType: 'SET', docId: 'DOC_SET',
      data: { title: 'First' }, idempotencyRef: ikeyRef1,
    });
    expect(ctx.store.get('Companies/COMP_01/AuditLogs/AUTO_1').action).toBe('CREATE');

    const ikeyRef2 = ctx.createDocRef('Companies/COMP_01/IdempotentKeys/KEY_SET2');
    await executeUniversalSync({
      ...baseParams, db: ctx.db, actionType: 'SET', docId: 'DOC_SET',
      data: { title: 'Second' }, idempotencyRef: ikeyRef2,
    });
    expect(ctx.store.get('Companies/COMP_01/AuditLogs/AUTO_1').action).toBe('UPDATE');
  });

  it('DELETE: 문서 삭제 실행 및 이전 스냅샷이 포함된 DELETE 감사로그 기록', async () => {
    ctx.store.set('Companies/COMP_01/SalesOrders/DOC_DEL', { title: 'To Delete' });
    const ikeyRef = ctx.createDocRef('Companies/COMP_01/IdempotentKeys/KEY_DEL');
    const result = await executeUniversalSync({
      ...baseParams, db: ctx.db, actionType: 'DELETE', docId: 'DOC_DEL',
      data: {}, idempotencyRef: ikeyRef,
    });
    expect(result.success).toBe(true);
    expect(ctx.store.has('Companies/COMP_01/SalesOrders/DOC_DEL')).toBe(false);
    expect(ctx.store.get('Companies/COMP_01/AuditLogs/AUTO_1').action).toBe('DELETE');
  });

  it('입력 검증 실패: 잘못된 actionType 또는 docId 누락 시 거부 및 쓰기 0회', async () => {
    const ikeyRef = ctx.createDocRef('Companies/COMP_01/IdempotentKeys/KEY_INV');
    await expect(
      executeUniversalSync({
        ...baseParams, db: ctx.db, actionType: 'UNKNOWN',
        docId: 'DOC_1', data: { a: 1 }, idempotencyRef: ikeyRef,
      })
    ).rejects.toThrow('Invalid actionType or missing docId for UPDATE/SET/DELETE');

    await expect(
      executeUniversalSync({
        ...baseParams, db: ctx.db, actionType: 'UPDATE',
        data: { a: 1 }, idempotencyRef: ikeyRef,
      })
    ).rejects.toThrow('Invalid actionType or missing docId for UPDATE/SET/DELETE');

    expect(ctx.writeOps.filter((w) => w.path.includes('SalesOrders'))).toHaveLength(0);
  });
});
