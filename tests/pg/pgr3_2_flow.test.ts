import { describe, it, expect, beforeAll, afterAll } from 'vitest';
import crypto from 'node:crypto';
import { cleanupTestDb } from './fixtures/pgr3_0_fixture';
import {
  initPg32,
  withAdmin,
  api,
  countRows,
  Pg32Env,
} from './fixtures/pgr3_2_seed';

describe('PGR3-2: 대표 문서 흐름(영업 5절·구매 6절·무역 19절)', () => {
  let env: Pg32Env;
  let A: { token: string; companyId: string };

  beforeAll(async () => {
    env = await initPg32('r2_flow');
    A = { token: env.tokenA, companyId: env.seed.companyAId };
  });
  afterAll(async () => {
    await cleanupTestDb(env?.testDbName);
  });

  // 생성 201 → 목록 → 단건 → 수정 → 전이 1회 → 허용 안 된 전이 400 → 취소
  async function flow(opts: {
    resource: string;
    body: any;
    docNo: RegExp;
    patch: Record<string, unknown>;
    from: string;
    to: string;
    badTo: string;
    filter: [string, string];
    cancelStatus?: 200 | 409; // PGR119: 범용 취소가 막히는 상태면 409
    table?: string; // cancelStatus 409 일 때 행을 다시 읽을 표
  }) {
    const created = await api('POST', opts.resource, { ...A, body: opts.body });
    expect(created.status, JSON.stringify(created.json)).toBe(201);
    expect(created.json.document_no).toMatch(opts.docNo);
    expect(created.json.status).toBe(opts.from);
    const id = created.json.id;

    const list = await api('GET', opts.resource, { ...A, search: { [opts.filter[0]]: opts.filter[1] } });
    expect(list.status).toBe(200);
    expect(list.json.rows.map((r: any) => r.id)).toContain(id);

    const one = await api('GET', opts.resource, { ...A, id });
    expect(one.status).toBe(200);
    expect(one.json.id).toBe(id);

    const patched = await api('PATCH', opts.resource, {
      ...A,
      id,
      body: { row_version: Number(one.json.row_version), ...opts.patch },
    });
    expect(patched.status, JSON.stringify(patched.json)).toBe(200);
    for (const [k, v] of Object.entries(opts.patch)) expect(patched.json[k]).toBe(v);

    const moved = await api('POST', opts.resource, {
      ...A,
      id,
      sub: 'transition',
      body: { from: opts.from, to: opts.to },
    });
    expect(moved.status, JSON.stringify(moved.json)).toBe(200);
    expect(moved.json.status).toBe(opts.to);

    const bad = await api('POST', opts.resource, {
      ...A,
      id,
      sub: 'transition',
      body: { from: opts.to, to: opts.badTo },
    });
    expect(bad.status).toBe(400);
    expect(bad.json.error?.code).toBe('TRANSITION_NOT_ALLOWED');

    const cancelled = await api('POST', opts.resource, {
      ...A,
      id,
      sub: 'cancel',
      body: { reason: '시험 취소' },
    });
    if (opts.cancelStatus === 409) {
      // PGR119: 이 상태에서는 범용 취소를 막는다 — 409 이고 행은 그대로
      expect(cancelled.status, JSON.stringify(cancelled.json)).toBe(409);
      expect(cancelled.json.error?.code).toBe('CONFLICT');
      const [r] = await withAdmin(env, async (c) => (await c.query(`SELECT status, cancelled_at FROM app.${opts.table} WHERE id = $1`, [id])).rows);
      expect(r.status).toBe(opts.to);
      expect(r.cancelled_at).toBeNull();
      return;
    }
    expect(cancelled.status, JSON.stringify(cancelled.json)).toBe(200);
    expect(cancelled.json.cancelled_at).toBeDefined();
  }

  it('영업 5절: 수주 sales-orders', async () => {
    await flow({
      resource: 'sales-orders',
      body: {
        party_id: env.seed.partyId,
        order_date: '2026-03-15',
        delivery_due_date: '2026-03-30',
        shipping_address: { line1: '서울' },
        recipient_name: '홍길동',
      },
      docNo: /^SO-2026-\d{8}$/,
      patch: { recipient_name: '김철수' },
      from: 'DRAFT',
      to: 'APPROVED',
      badTo: 'FULFILLED',
      cancelStatus: 409,
      table: 'sales_order',
      filter: ['party_id', env.seed.partyId],
    });
  });

  it('구매 6절: 발주 purchase-orders', async () => {
    await flow({
      resource: 'purchase-orders',
      body: {
        supplier_id: env.seed.partyId,
        order_date: '2026-04-01',
        warehouse_id: env.seed.warehouseId,
      },
      docNo: /^PO-2026-\d{8}$/,
      patch: { currency_code: 'USD' },
      from: 'DRAFT',
      to: 'ISSUED',
      badTo: 'RECEIVED',
      cancelStatus: 409,
      table: 'purchase_order',
      filter: ['supplier_id', env.seed.partyId],
    });
  });

  it('무역 19절: 수입선적 import-shipments', async () => {
    await flow({
      resource: 'import-shipments',
      body: { supplier_id: env.seed.partyId, incoterm: 'FOB', vessel_or_flight: 'KE123' },
      docNo: /^IMS-\d{4}-\d{8}$/,
      patch: { incoterm: 'CIF' },
      from: 'PLANNED',
      to: 'SHIPPED',
      badTo: 'SETTLED',
      filter: ['supplier_id', env.seed.partyId],
    });
  });

  it('서버 공급 열을 본문에 넣으면 400 이고 쓰기 0', async () => {
    const before = await countRows(env, 'sales_order');
    const base = { party_id: env.seed.partyId, order_date: '2026-03-15' };
    const injected: Record<string, unknown> = {
      company_id: env.seed.companyBId,
      branch_id: env.seed.branchAId,
      created_by: env.seed.memberAId,
      status: 'APPROVED',
      document_no: 'SO-HACK-1',
    };
    for (const [k, v] of Object.entries(injected)) {
      const r = await api('POST', 'sales-orders', { ...A, body: { ...base, [k]: v } });
      expect(r.status, k).toBe(400);
    }
    expect(await countRows(env, 'sales_order')).toBe(before);
  });

  it('다른 회사 id 는 404', async () => {
    const r = await api('GET', 'sales-orders', { ...A, id: env.otherCompanyOrderId });
    expect(r.status).toBe(404);
    const cancel = await api('POST', 'sales-orders', {
      ...A,
      id: env.otherCompanyOrderId,
      sub: 'cancel',
      body: { reason: '타사 취소 시도' },
    });
    expect(cancel.status).toBe(404);
  });

  it('read 권한만 있는 멤버의 POST 는 403 이고 쓰기 0', async () => {
    const before = await countRows(env, 'sales_order');
    const read = await api('GET', 'sales-orders', { token: env.tokenRead, companyId: A.companyId });
    expect(read.status).toBe(200);
    const r = await api('POST', 'sales-orders', {
      token: env.tokenRead,
      companyId: A.companyId,
      body: { party_id: env.seed.partyId, order_date: '2026-03-15' },
    });
    expect(r.status).toBe(403);
    expect(await countRows(env, 'sales_order')).toBe(before);
  });

  it('readOnly 자원 POST 는 405 이고 쓰기 0', async () => {
    const before = await countRows(env, 'sales_order_line');
    const r = await api('POST', 'sales-order-lines', {
      ...A,
      body: {
        sales_order_id: crypto.randomUUID(),
        line_no: 1,
        item_id: env.seed.itemId,
        quantity: '1',
        unit_price: '100',
      },
    });
    expect(r.status).toBe(405);
    expect(r.json.error?.code).toBe('READ_ONLY_RESOURCE');
    expect(await countRows(env, 'sales_order_line')).toBe(before);
  });

  it('민감 열(source_hash)은 목록·단건 응답에 없다', async () => {
    const id = crypto.randomUUID();
    await withAdmin(env, (c) =>
      c.query(
        `INSERT INTO app.trade_document (id, company_id, document_no, trade_type, document_type, source_hash)
         VALUES ($1, $2, 'TD-SEED-1', 'IMPORT', 'INVOICE', '\\xdeadbeef')`,
        [id, env.seed.companyAId]
      )
    );
    const one = await api('GET', 'trade-documents', { ...A, id });
    expect(one.status).toBe(200);
    expect(one.json.id).toBe(id);
    expect('source_hash' in one.json).toBe(false);
    const list = await api('GET', 'trade-documents', { ...A, search: { trade_type: 'IMPORT' } });
    expect(list.status).toBe(200);
    expect(list.json.rows.length).toBeGreaterThanOrEqual(1);
    for (const row of list.json.rows) expect('source_hash' in row).toBe(false);
  });
});
