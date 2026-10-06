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
    id: path.split('/').pop()!,
    path,
    get: vi.fn(async () => ({
      exists: store.has(path),
      data: () => store.get(path),
    })),
    set: vi.fn(async (data: any, opts?: any) => {
      const existing = store.get(path) || {};
      const merged = opts?.merge && store.has(path) ? { ...existing, ...data } : { ...data };
      if (data.attempts && typeof data.attempts._increment === 'number') {
        const prev = typeof existing.attempts === 'number' ? existing.attempts : 0;
        merged.attempts = prev + data.attempts._increment;
      }
      store.set(path, merged);
    }),
  });

  const adminDb: any = {
    doc: (p: string) => createDocRef(p),
    collection: (col: string) => ({
      doc: (id: string) => createDocRef(`${col}/${id}`),
    }),
  };

  const client: any = {
    query: vi.fn(async (sql: string, params?: any[]) => {
      queryLogs.push({ text: sql, values: params });
      if (sql.includes('UPDATE InventoryReservations')) {
        return { rowCount: 1, rows: [{ reservation_id: 'RES_1' }] };
      }
      return { rowCount: 0, rows: [] };
    }),
  };

  return { client, adminDb, store, queryLogs };
}

describe('outboxRelay.behavior - outboxPostgresRelay 동작 검증', () => {
  let ctx: ReturnType<typeof createPgRelayContext>;

  beforeEach(() => { ctx = createPgRelayContext(); });

  it('초기화 및 예약 해제: 30분 초과 예약 재고 해제 쿼리 수행 및 미처리 이벤트 0건 시 빈 배열 반환', async () => {
    const dispatched = await processPostgresOutboxRelay(ctx.client, ctx.adminDb);
    expect(dispatched).toEqual([]);
    expect(ctx.queryLogs[0].text).toContain('UPDATE InventoryReservations');
    expect(ctx.queryLogs[1].text).toContain('FOR UPDATE SKIP LOCKED');
    expect(ctx.queryLogs.find((q) => q.text.includes('WHERE outbox_id = ANY'))).toBeUndefined();
  });

  it('정상 경로: 4가지 event_type별 기대 Firestore 경로 쓰기 및 상태 마킹 쿼리 호출 (HONEST1 정직 상태)', async () => {
    const events = [
      { outbox_id: 'e1', event_type: 'INVENTORY_ADJUSTMENT', payload: { company_code: 'C1', item_code: 'ITM1', new_qty: 45 } },
      { outbox_id: 'e2', event_type: 'SALES_ORDER_CLOSED', payload: JSON.stringify({ company_code: 'C1', order_id: 'SO1' }) },
      { outbox_id: 'e3', event_type: 'EDI_856_DISPATCH', payload: { company_code: 'C1', asn_number: 'ASN99' } },
      { outbox_id: 'e4', event_type: 'ShipmentConfirmedEvent', payload: { company_code: 'C1', productId: 'PRD1', quantity: 10 } }];
    ctx.client.query.mockImplementation(async (sql: string, params?: any[]) => {
      ctx.queryLogs.push({ text: sql, values: params });
      if (sql.includes('UPDATE InventoryReservations')) return { rowCount: 0, rows: [] };
      if (sql.includes('SELECT outbox_id')) return { rowCount: events.length, rows: events };
      return { rowCount: events.length, rows: [] };
    });

    const dispatched = await processPostgresOutboxRelay(ctx.client, ctx.adminDb);
    expect(dispatched).toEqual(['e1', 'e2', 'e3', 'e4']);

    expect(ctx.store.get('Companies/C1/Items/ITM1').stock_qty).toBe(45);
    expect(ctx.store.get('Companies/C1/SalesOrders/SO1').status).toBe('COMPLETED');
    expect(ctx.store.get('Companies/C1/EdiAsnLogs/ASN99').status).toBe('PENDING_TRANSPORT');
    expect(ctx.store.get('Companies/C1/EdiAsnLogs/ASN99').queued_at).toBeDefined();
    expect(ctx.store.get('Companies/C1/Items/PRD1').quantity).toEqual({ _increment: -10 });

    for (const id of ['e1', 'e2', 'e3', 'e4']) {
      expect(ctx.store.get(`ProcessedOutboxEvents/${id}`)).toBeDefined();
    }
    const updateCall = ctx.queryLogs.find((q) => q.text.includes('WHERE outbox_id = ANY'));
    expect(updateCall?.values?.[0]).toEqual(['e1', 'e2', 'e3', 'e4']);
  });

  it('중복 처리(멱등성): 이미 ProcessedOutboxEvents에 있는 outbox_id는 Firestore 비즈니스 문서 쓰기를 건너뜀', async () => {
    ctx.store.set('ProcessedOutboxEvents/e_dup', { processed_at: '2026-01-01' });
    const events = [{ outbox_id: 'e_dup', event_type: 'INVENTORY_ADJUSTMENT', payload: { company_code: 'C1', item_code: 'ITM1', new_qty: 999 } }];

    ctx.client.query.mockImplementation(async (sql: string, params?: any[]) => {
      ctx.queryLogs.push({ text: sql, values: params });
      if (sql.includes('SELECT outbox_id')) return { rowCount: 1, rows: events };
      return { rowCount: 0, rows: [] };
    });

    const dispatched = await processPostgresOutboxRelay(ctx.client, ctx.adminDb);
    expect(dispatched).toEqual(['e_dup']);
    expect(ctx.store.has('Companies/C1/Items/ITM1')).toBe(false);
  });

  it('일시 오류 이벤트: processed 목록에 미포함(재시도 보장) 및 DLQ attempts 증가', async () => {
    const events = [
      {
        outbox_id: 'err_transient',
        event_type: 'INVENTORY_ADJUSTMENT',
        payload: JSON.stringify({ company_code: 'C1', item_code: 'ITM1', new_qty: 3 }),
      },
    ];
    const origDoc = ctx.adminDb.doc;
    ctx.adminDb.doc = (path: string) => {
      const ref = origDoc(path);
      if (path === 'Companies/C1/Items/ITM1') {
        ref.set = vi.fn(async () => {
          throw new Error('Firestore unavailable');
        });
      }
      return ref;
    };
    ctx.client.query.mockImplementation(async (sql: string, params?: any[]) => {
      ctx.queryLogs.push({ text: sql, values: params });
      if (sql.includes('SELECT outbox_id')) return { rowCount: 1, rows: events };
      return { rowCount: 0, rows: [] };
    });

    const dispatched = await processPostgresOutboxRelay(ctx.client, ctx.adminDb);
    expect(dispatched).toEqual([]);
    const dlqDoc = ctx.store.get('System_DLQ/err_transient');
    expect(dlqDoc).toBeDefined();
    expect(dlqDoc.attempts).toBe(1);
    expect(dlqDoc.last_error).toContain('Firestore unavailable');
    const updateCall = ctx.queryLogs.find((q) => q.text.includes('WHERE outbox_id = ANY'));
    expect(updateCall).toBeUndefined();
  });

  it('잘못된 JSON 이벤트: DLQ 기록 성공(raw_payload 보존) 및 영구 불량 종결(processed 표시)', async () => {
    const events = [{ outbox_id: 'err_json', event_type: 'INVENTORY_ADJUSTMENT', payload: 'INVALID_JSON{' }];
    ctx.client.query.mockImplementation(async (sql: string, params?: any[]) => {
      ctx.queryLogs.push({ text: sql, values: params });
      if (sql.includes('SELECT outbox_id')) return { rowCount: 1, rows: events };
      return { rowCount: 0, rows: [] };
    });

    const dispatched = await processPostgresOutboxRelay(ctx.client, ctx.adminDb);
    expect(dispatched).toEqual(['err_json']);
    const dlqDoc = ctx.store.get('System_DLQ/err_json');
    expect(dlqDoc).toBeDefined();
    expect(dlqDoc.original_action.raw_payload).toBe('INVALID_JSON{');
    expect(dlqDoc.attempts).toBe(1);
    const updateCall = ctx.queryLogs.find((q) => q.text.includes('WHERE outbox_id = ANY'));
    expect(updateCall?.values?.[0]).toEqual(['err_json']);
  });

  it('동일 이벤트 연속 실패: DLQ 문서 1개 유지 및 attempts 2로 증가 (중복 방지)', async () => {
    const events = [{ outbox_id: 'err_repeat', event_type: 'INVENTORY_ADJUSTMENT', payload: null }];
    ctx.client.query.mockImplementation(async (sql: string, params?: any[]) => {
      ctx.queryLogs.push({ text: sql, values: params });
      if (sql.includes('SELECT outbox_id')) return { rowCount: 1, rows: events };
      return { rowCount: 0, rows: [] };
    });

    await processPostgresOutboxRelay(ctx.client, ctx.adminDb);
    await processPostgresOutboxRelay(ctx.client, ctx.adminDb);

    const dlqKeys = Array.from(ctx.store.keys()).filter((k) => k.startsWith('System_DLQ/'));
    expect(dlqKeys).toEqual(['System_DLQ/err_repeat']);
    const dlqDoc = ctx.store.get('System_DLQ/err_repeat');
    expect(dlqDoc.attempts).toBe(2);
  });

  it('DLQ 저장 자체의 DB 에러 시: 해당 outbox_id는 dispatchedIds에 추가되지 않음', async () => {
    const events = [{ outbox_id: 'fatal_err', event_type: 'INVENTORY_ADJUSTMENT', payload: null }];
    ctx.adminDb.collection = () => ({
      doc: (id: string) => ({
        id,
        get: async () => ({ exists: false }),
        set: vi.fn(async () => { throw new Error('Firestore DLQ quota exceeded'); }),
      }),
    });
    ctx.client.query.mockImplementation(async (sql: string, params?: any[]) => {
      ctx.queryLogs.push({ text: sql, values: params });
      if (sql.includes('SELECT outbox_id')) return { rowCount: 1, rows: events };
      return { rowCount: 0, rows: [] };
    });

    const dispatched = await processPostgresOutboxRelay(ctx.client, ctx.adminDb);
    expect(dispatched).toEqual([]);
    expect(ctx.queryLogs.find((q) => q.text.includes('WHERE outbox_id = ANY'))).toBeUndefined();
  });
});
