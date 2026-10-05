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
  const dlqEntries: any[] = [];
  const queryLogs: Array<{ text: string; values?: any[] }> = [];

  const createDocRef = (path: string): any => ({
    id: path.split('/').pop()!,
    path,
    get: vi.fn(async () => ({
      exists: store.has(path),
      data: () => store.get(path),
    })),
    set: vi.fn(async (data: any, opts?: any) => {
      const merged = opts?.merge && store.has(path) ? { ...store.get(path), ...data } : data;
      store.set(path, merged);
    }),
  });

  const adminDb: any = {
    doc: (p: string) => createDocRef(p),
    collection: (col: string) => ({
      doc: (id: string) => createDocRef(`${col}/${id}`),
      add: vi.fn(async (data: any) => {
        dlqEntries.push(data);
        return { id: 'DLQ_ID' };
      }),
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

  return { client, adminDb, store, dlqEntries, queryLogs };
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

  it('정상 경로: 4가지 event_type별 기대 Firestore 경로 쓰기 및 상태 마킹 쿼리 호출', async () => {
    const events = [
      { outbox_id: 'e1', event_type: 'INVENTORY_ADJUSTMENT', payload: { company_code: 'C1', item_code: 'ITM1', new_qty: 45 } },
      { outbox_id: 'e2', event_type: 'SALES_ORDER_CLOSED', payload: JSON.stringify({ company_code: 'C1', order_id: 'SO1' }) },
      { outbox_id: 'e3', event_type: 'EDI_856_DISPATCH', payload: { company_code: 'C1', asn_number: 'ASN99' } },
      { outbox_id: 'e4', event_type: 'ShipmentConfirmedEvent', payload: { company_code: 'C1', productId: 'PRD1', quantity: 10 } },
    ];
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
    expect(ctx.store.get('Companies/C1/EdiAsnLogs/ASN99').status).toBe('SENT');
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

  it('부분 실패 및 [결함 후보]: payload 누락 시 System_DLQ에 기록되나 dispatchedIds에 포함되어 processed=true로 갱신됨', async () => {
    const events = [{ outbox_id: 'err_empty', event_type: 'INVENTORY_ADJUSTMENT', payload: null }];
    ctx.client.query.mockImplementation(async (sql: string, params?: any[]) => {
      ctx.queryLogs.push({ text: sql, values: params });
      if (sql.includes('SELECT outbox_id')) return { rowCount: 1, rows: events };
      return { rowCount: 0, rows: [] };
    });

    const dispatched = await processPostgresOutboxRelay(ctx.client, ctx.adminDb);
    expect(ctx.dlqEntries).toHaveLength(1);
    expect(ctx.dlqEntries[0].error_reason).toContain('Empty payload');

    // 결함 후보: 오류 발생 건이 dispatchedIds에 들어가 OutboundTransactions가 processed=true로 마킹됨 (재시도 불가)
    expect(dispatched).toEqual(['err_empty']);
    const updateCall = ctx.queryLogs.find((q) => q.text.includes('WHERE outbox_id = ANY'));
    expect(updateCall?.values?.[0]).toEqual(['err_empty']);
  });

  it('[결함 후보] 잘못된 JSON payload 시 DLQ add 블록의 JSON.parse 재실행으로 DLQ 저장마저 실패하고 dispatchedIds 누락됨', async () => {
    const events = [{ outbox_id: 'err_json', event_type: 'INVENTORY_ADJUSTMENT', payload: 'INVALID_JSON{' }];
    ctx.client.query.mockImplementation(async (sql: string, params?: any[]) => {
      ctx.queryLogs.push({ text: sql, values: params });
      if (sql.includes('SELECT outbox_id')) return { rowCount: 1, rows: events };
      return { rowCount: 0, rows: [] };
    });

    const dispatched = await processPostgresOutboxRelay(ctx.client, ctx.adminDb);
    expect(ctx.dlqEntries).toHaveLength(0); // DLQ 저장 실패
    expect(dispatched).toEqual([]); // 결함으로 인해 PostgreSQL 업데이트 목록에서 누락됨
  });

  it('DLQ 저장 자체의 DB 에러 시: 해당 outbox_id는 dispatchedIds에 추가되지 않음', async () => {
    const events = [{ outbox_id: 'fatal_err', event_type: 'INVENTORY_ADJUSTMENT', payload: null }];
    ctx.adminDb.collection = () => ({
      doc: (id: string) => ({ id, get: async () => ({ exists: false }) }),
      add: vi.fn(async () => { throw new Error('Firestore DLQ quota exceeded'); }),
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
