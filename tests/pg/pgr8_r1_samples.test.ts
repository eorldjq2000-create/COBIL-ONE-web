import crypto from 'node:crypto';
import { describe, it, expect, beforeAll, afterAll } from 'vitest';
import { initPg81, api, withAdmin, type Pg81Env } from './fixtures/pgr8_r1_fixture';
import { cleanupTestDb } from './fixtures/pgr3_0_fixture';
import { getResource } from '../../src/server/resources';
import { salespurchaseResources } from '../../src/server/resources/domains/sales_purchase';

describe('PGR8-R1 샘플 요청', () => {
  let env: Pg81Env;
  beforeAll(async () => { env = await initPg81('pgr8_r1_samples'); });
  afterAll(async () => { await cleanupTestDb(env?.testDbName); });
  const a = () => ({ token: env.tokenA, companyId: env.seed.companyAId });
  const body = () => ({ party_id: env.seed.partyId, item_id: env.seed.itemId,
    quantity: '5.000001', requested_on: '2026-11-08', memo: '고객 평가용 샘플' });

  it('시험의 수동 등록 없이 기본 도메인에 sample-requests가 등록된다', () => {
    expect(salespurchaseResources.find((d) => d.name === 'sample-requests')).toBeDefined();
    expect(getResource('sample-requests')?.table).toBe('sample_request');
  });

  it('생성→목록→수정→DRAFT/REQUESTED/SHIPPED/CLOSED, 금지 전이는 400', async () => {
    const created = await api('POST', 'sample-requests', { ...a(), body: body() });
    expect(created.status).toBe(201);
    expect(created.json).toMatchObject({ quantity: '5.000001', memo: body().memo, status: 'DRAFT' });
    expect(created.json.document_no).toMatch(/^SR-2026-\d{8}$/);
    const id = created.json.id;
    const listed = await api('GET', 'sample-requests', { ...a(), search: { item_id: env.seed.itemId } });
    expect(listed.status).toBe(200);
    expect(listed.json.rows.find((r: any) => r.id === id)).toMatchObject({
      party_id: env.seed.partyId, quantity: '5.000001', memo: body().memo,
    });
    const patched = await api('PATCH', 'sample-requests', {
      ...a(), id, body: { row_version: 1, quantity: '6', memo: null },
    });
    expect(patched.status).toBe(200);
    expect(patched.json.quantity).toBe('6.000000');
    for (const [from, to] of [['DRAFT', 'REQUESTED'], ['REQUESTED', 'SHIPPED'], ['SHIPPED', 'CLOSED']]) {
      if (from === 'REQUESTED') {
        const bad = await api('POST', 'sample-requests', {
          ...a(), id, sub: 'transition', body: { from, to: 'CLOSED' },
        });
        expect(bad.status).toBe(400);
      }
      const moved = await api('POST', 'sample-requests', { ...a(), id, sub: 'transition', body: { from, to } });
      expect(moved.status).toBe(200);
      expect(moved.json.status).toBe(to);
    }
    const locked = await api('PATCH', 'sample-requests', {
      ...a(), id, body: { row_version: 5, memo: '확정 후 변경' },
    });
    expect(locked.status).toBe(409);
  });

  it('다른 회사 목록·단건·변경·전이·취소를 격리한다', async () => {
    const created = await api('POST', 'sample-requests', { ...a(), body: body() });
    expect(created.status).toBe(201);
    const id = created.json.id;
    const b = { token: env.tokenB, companyId: env.seed.companyBId };
    const list = await api('GET', 'sample-requests', b);
    expect(list.status).toBe(200);
    expect(list.json.rows).toEqual([]);
    expect((await api('GET', 'sample-requests', { ...b, id })).status).toBe(404);
    expect((await api('PATCH', 'sample-requests', { ...b, id, body: { row_version: 1, memo: '타사' } })).status).toBe(404);
    expect((await api('POST', 'sample-requests', { ...b, id, sub: 'transition', body: { from: 'DRAFT', to: 'REQUESTED' } })).status).toBe(404);
    expect((await api('POST', 'sample-requests', { ...b, id, sub: 'cancel', body: { reason: '타사' } })).status).toBe(404);
    const noPermission = await api('POST', 'sample-requests', { ...a(), token: env.tokenRO, body: body() });
    expect(noPermission.status).toBe(403);
  });

  it('다른 회사의 거래처·품목을 샘플에 연결할 수 없다', async () => {
    const party = crypto.randomUUID();
    const item = crypto.randomUUID();
    await withAdmin(env, async (c) => {
      const uom = crypto.randomUUID();
      await c.query(`insert into app.uom(id,company_id,code,name,dimension) values ($1,$2,'EA-B','개','COUNT')`, [uom, env.seed.companyBId]);
      await c.query(`insert into app.party(id,company_id,party_code,legal_name,normalized_name) values ($1,$2,'B','거래처B','b')`, [party, env.seed.companyBId]);
      await c.query(`insert into app.item(id,company_id,sku,name,base_uom_id) values ($1,$2,'B','품목B',$3)`, [item, env.seed.companyBId, uom]);
    });
    for (const override of [{ party_id: party }, { item_id: item }]) {
      const bad = await api('POST', 'sample-requests', { ...a(), body: { ...body(), ...override } });
      expect(bad.status).toBe(409);
    }
  });

  it.each(['0', '-1', '', ' ', '1.1234567'])('샘플 수량 %s는 거부한다', async (quantity) => {
    const bad = await api('POST', 'sample-requests', { ...a(), body: { ...body(), quantity } });
    expect(bad.status).toBe(400);
  });

  it('취소 후 목록에서 제외되고 감사 기록이 남는다', async () => {
    const created = await api('POST', 'sample-requests', { ...a(), body: body() });
    expect(created.status).toBe(201);
    const id = created.json.id;
    const cancelled = await api('POST', 'sample-requests', { ...a(), id, sub: 'cancel', body: { reason: '요청 철회' } });
    expect(cancelled.status).toBe(200);
    const list = await api('GET', 'sample-requests', a());
    expect(list.json.rows.some((r: any) => r.id === id)).toBe(false);
    const audited = await withAdmin(env, (c) => c.query(
      `select count(*)::int as n from app.audit_event where resource_id = $1`, [id],
    ));
    expect(audited.rows[0].n).toBeGreaterThanOrEqual(2);
  });
});
