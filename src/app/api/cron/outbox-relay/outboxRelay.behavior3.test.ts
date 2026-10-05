import { describe, it, expect, vi, beforeEach } from 'vitest';
import { processPostgresOutboxRelay } from './outboxPostgresRelay';

vi.mock('firebase-admin/firestore', () => ({
  FieldValue: {
    serverTimestamp: () => 'MOCK_TIMESTAMP',
    increment: (n: number) => ({ _increment: n }),
  },
}));

function createPgRelayContext() {
  const store = new Map<string, any>();
  const queryLogs: Array<{ text: string; values?: any[] }> = [];
  const createDocRef = (path: string): any => ({
    id: path.split('/').pop()!, path,
    get: vi.fn(async () => ({ exists: store.has(path), data: () => store.get(path) })),
    set: vi.fn(async (data: any, opts?: any) => {
      const existing = store.get(path) || {};
      const merged = opts?.merge && store.has(path) ? { ...existing, ...data } : { ...data };
      if (data.attempts && typeof data.attempts._increment === 'number') {
        merged.attempts = (typeof existing.attempts === 'number' ? existing.attempts : 0) + data.attempts._increment;
      }
      store.set(path, merged);
    }),
  });
  const adminDb: any = {
    doc: vi.fn((p: string) => createDocRef(p)),
    collection: vi.fn((col: string) => ({ doc: (id: string) => createDocRef(`${col}/${id}`) })),
  };
  const client: any = {
    query: vi.fn(async (sql: string, params?: any[]) => {
      queryLogs.push({ text: sql, values: params });
      return { rowCount: 0, rows: [] };
    }),
  };
  return { client, adminDb, store, queryLogs, createDocRef };
}

describe('outboxRelay.behavior3 - 영구 불량 종결·DLQ 호환·정상 이벤트 굶주림 방지', () => {
  let ctx: ReturnType<typeof createPgRelayContext>;

  beforeEach(() => { ctx = createPgRelayContext(); });

  it('1. payload null 이벤트: DLQ 1회 기록, permanent: true, processed UPDATE id 목록에 포함', async () => {
    const events = [{ outbox_id: 'e_null', event_type: 'INVENTORY_ADJUSTMENT', payload: null }];
    ctx.client.query.mockImplementation(async (sql: string, params?: any[]) => {
      ctx.queryLogs.push({ text: sql, values: params });
      if (sql.includes('SELECT outbox_id')) return { rowCount: 1, rows: events };
      return { rowCount: 0, rows: [] };
    });

    const dispatched = await processPostgresOutboxRelay(ctx.client, ctx.adminDb);
    expect(dispatched).toEqual(['e_null']);

    const dlqDoc = ctx.store.get('System_DLQ/e_null');
    expect(dlqDoc).toBeDefined();
    expect(dlqDoc.permanent).toBe(true);
    expect(dlqDoc.original_action.raw_payload).toBeNull();
    const updateCall = ctx.queryLogs.find((q) => q.text.includes('WHERE outbox_id = ANY'));
    expect(updateCall?.values?.[0]).toEqual(['e_null']);
  });

  it('2. 일시 오류(아이템 set throw) 1회: processed 목록 미포함, error_reason === last_error, created_at 존재', async () => {
    const events = [{ outbox_id: 'e_transient', event_type: 'INVENTORY_ADJUSTMENT', payload: { company_code: 'C1', item_code: 'FAIL', new_qty: 10 } }];
    ctx.client.query.mockImplementation(async (sql: string, params?: any[]) => {
      ctx.queryLogs.push({ text: sql, values: params });
      if (sql.includes('SELECT outbox_id')) return { rowCount: 1, rows: events };
      return { rowCount: 0, rows: [] };
    });
    ctx.adminDb.doc = vi.fn((path: string) => {
      const ref = ctx.createDocRef(path);
      if (path.includes('Items/FAIL')) ref.set = vi.fn(async () => { throw new Error('Firestore item set failed'); });
      return ref;
    });

    const dispatched = await processPostgresOutboxRelay(ctx.client, ctx.adminDb);
    expect(dispatched).toEqual([]);

    const dlqDoc = ctx.store.get('System_DLQ/e_transient');
    expect(dlqDoc).toBeDefined();
    expect(dlqDoc.permanent).toBe(false);
    expect(dlqDoc.error_reason).toBe(dlqDoc.last_error);
    expect(dlqDoc.error_reason).toContain('Firestore item set failed');
    expect(dlqDoc.created_at).toBe('MOCK_TIMESTAMP');
    expect(ctx.queryLogs.find((q) => q.text.includes('WHERE outbox_id = ANY'))).toBeUndefined();
  });

  it('3. DLQ attempts 4에서 실패(5회째): processed 포함, permanent: true, set 인자에 created_at 키 없음', async () => {
    ctx.store.set('System_DLQ/e_retry5', { attempts: 4, created_at: 'INITIAL_TIME' });
    const events = [{ outbox_id: 'e_retry5', event_type: 'INVENTORY_ADJUSTMENT', payload: { company_code: 'C1', item_code: 'FAIL5', new_qty: 5 } }];
    ctx.client.query.mockImplementation(async (sql: string, params?: any[]) => {
      ctx.queryLogs.push({ text: sql, values: params });
      if (sql.includes('SELECT outbox_id')) return { rowCount: 1, rows: events };
      return { rowCount: 0, rows: [] };
    });

    let dlqSetArgs: any = null;
    const origCol = ctx.adminDb.collection;
    ctx.adminDb.collection = vi.fn((col: string) => {
      const colObj = origCol(col);
      if (col === 'System_DLQ') {
        return {
          doc: (id: string) => {
            const ref = colObj.doc(id);
            const origSet = ref.set;
            ref.set = vi.fn(async (data: any, opts: any) => { dlqSetArgs = data; return origSet(data, opts); });
            return ref;
          },
        };
      }
      return colObj;
    });

    ctx.adminDb.doc = vi.fn((path: string) => {
      const ref = ctx.createDocRef(path);
      if (path.includes('Items/FAIL5')) ref.set = vi.fn(async () => { throw new Error('Network timeout'); });
      return ref;
    });

    const dispatched = await processPostgresOutboxRelay(ctx.client, ctx.adminDb);
    expect(dispatched).toEqual(['e_retry5']);

    const dlqDoc = ctx.store.get('System_DLQ/e_retry5');
    expect(dlqDoc.permanent).toBe(true);
    expect(dlqDoc.attempts).toBe(5);
    expect(dlqSetArgs).toBeDefined();
    expect('created_at' in dlqSetArgs).toBe(false);
    expect(dlqDoc.created_at).toBe('INITIAL_TIME');
  });

  it('4. payload 객체 { a: 1 } 처리 중 오류: raw_payload === \'{"a":1}\'', async () => {
    const events = [{ outbox_id: 'e_obj', event_type: 'INVENTORY_ADJUSTMENT', payload: { a: 1 } }];
    ctx.client.query.mockImplementation(async (sql: string, params?: any[]) => {
      ctx.queryLogs.push({ text: sql, values: params });
      if (sql.includes('SELECT outbox_id')) return { rowCount: 1, rows: events };
      return { rowCount: 0, rows: [] };
    });
    const origCol = ctx.adminDb.collection;
    ctx.adminDb.collection = vi.fn((col: string) => {
      const colObj = origCol(col);
      if (col === 'ProcessedOutboxEvents') {
        return { doc: (id: string) => ({ ...colObj.doc(id), set: vi.fn(async () => { throw new Error('Write error'); }) }) };
      }
      return colObj;
    });

    await processPostgresOutboxRelay(ctx.client, ctx.adminDb);
    const dlqDoc = ctx.store.get('System_DLQ/e_obj');
    expect(dlqDoc).toBeDefined();
    expect(dlqDoc.original_action.raw_payload).toBe('{"a":1}');
  });

  it('5. 정상 이벤트 + 영구 불량 이벤트 같은 배치: 둘 다 processed 목록 포함(정상 이벤트 기아 방지)', async () => {
    const events = [
      { outbox_id: 'e_norm', event_type: 'INVENTORY_ADJUSTMENT', payload: { company_code: 'C1', item_code: 'GOOD', new_qty: 20 } },
      { outbox_id: 'e_bad', event_type: 'INVENTORY_ADJUSTMENT', payload: null },
    ];
    ctx.client.query.mockImplementation(async (sql: string, params?: any[]) => {
      ctx.queryLogs.push({ text: sql, values: params });
      if (sql.includes('SELECT outbox_id')) return { rowCount: 2, rows: events };
      return { rowCount: 0, rows: [] };
    });

    const dispatched = await processPostgresOutboxRelay(ctx.client, ctx.adminDb);
    expect(dispatched).toEqual(['e_norm', 'e_bad']);

    expect(ctx.store.get('Companies/C1/Items/GOOD').stock_qty).toBe(20);
    const dlqDoc = ctx.store.get('System_DLQ/e_bad');
    expect(dlqDoc).toBeDefined();
    expect(dlqDoc.permanent).toBe(true);

    const updateCall = ctx.queryLogs.find((q) => q.text.includes('WHERE outbox_id = ANY'));
    expect(updateCall?.values?.[0]).toEqual(['e_norm', 'e_bad']);
  });
});
