import crypto from 'node:crypto';
import { Client } from 'pg';
import { describe, it, expect, beforeAll, afterAll } from 'vitest';
import { initPg81, api, withAdmin, type Pg81Env } from './fixtures/pgr8_r1_fixture';
import { adminConfig, cleanupTestDb } from './fixtures/pgr3_0_fixture';

describe('PGR8-R1 견적 합계', () => {
  let env: Pg81Env;
  beforeAll(async () => { env = await initPg81('pgr8_r1_quote'); });
  afterAll(async () => { await cleanupTestDb(env?.testDbName); });
  const a = () => ({ token: env.tokenA, companyId: env.seed.companyAId });
  const body = () => ({ party_id: env.seed.partyId, quotation_date: '2026-11-08', valid_until: '2026-12-08' });
  const line = (quotation_id: string, line_no = 1) => ({ quotation_id, line_no,
    item_id: env.seed.itemId, quantity: '2', unit_price: '10000', discount_amount_krw: 1000, tax_amount_krw: 1900 });
  async function quote() {
    const response = await api('POST', 'sales-quotations', { ...a(), body: body() });
    expect(response.status).toBe(201);
    return response.json.id as string;
  }
  async function expectTotals(id: string, supply: string, tax: string) {
    const result = await api('GET', 'sales-quotations', { ...a(), id });
    expect(result.status).toBe(200);
    expect(result.json).toMatchObject({ total_supply_krw: supply, total_tax_krw: tax,
      total_amount_krw: (BigInt(supply) + BigInt(tax)).toString() });
  }

  it('생성→목록에 유효일·합계·기존 기회 ID, 타사 격리와 금지 전이', async () => {
    const id = await quote();
    const listed = await api('GET', 'sales-quotations', a());
    expect(listed.status).toBe(200);
    const row = listed.json.rows.find((r: any) => r.id === id);
    expect(row).toHaveProperty('opportunity_id', null);
    expect(new Date(row.valid_until).getTime()).toBe(new Date('2026-12-08T00:00:00+09:00').getTime());
    await expectTotals(id, '0', '0');
    const b = { token: env.tokenB, companyId: env.seed.companyBId };
    expect((await api('GET', 'sales-quotations', { ...b, id })).status).toBe(404);
    const other = await api('GET', 'sales-quotations', b);
    expect(other.status).toBe(200);
    expect(other.json.rows.some((r: any) => r.id === id)).toBe(false);
    expect((await api('POST', 'sales-quotations', {
      ...a(), id, sub: 'transition', body: { from: 'DRAFT', to: 'ACCEPTED' },
    })).status).toBe(400);
  });

  it.each(['total_supply_krw', 'total_tax_krw', 'total_amount_krw'])('서버 계산 열 %s 직접 입력·수정 거부', async (key) => {
    const bad = await api('POST', 'sales-quotations', { ...a(), body: { ...body(), [key]: 999 } });
    expect(bad.status).toBe(400);
    const id = await quote();
    const patch = await api('PATCH', 'sales-quotations', { ...a(), id, body: { row_version: 1, [key]: 999 } });
    expect(patch.status).toBe(400);
    await expectTotals(id, '0', '0');
  });

  it('라인 API 생성·수정·취소는 같은 트랜잭션에서 합계를 반영한다', async () => {
    const id = await quote();
    const created = await api('POST', 'sales-quotation-lines', { ...a(), body: line(id) });
    expect(created.status).toBe(201);
    await expectTotals(id, '19000', '1900');
    const patched = await api('PATCH', 'sales-quotation-lines', {
      ...a(), id: created.json.id, body: { row_version: 1, quantity: '3', tax_amount_krw: 2900 },
    });
    expect(patched.status).toBe(200);
    await expectTotals(id, '29000', '2900');
    const cancelled = await api('POST', 'sales-quotation-lines', {
      ...a(), id: created.json.id, sub: 'cancel', body: { reason: '취소' },
    });
    expect(cancelled.status).toBe(200);
    await expectTotals(id, '0', '0');
  });

  it('라인 부모 이동·삭제·롤백, 소수 반올림과 큰 정수 합계', async () => {
    const first = await quote();
    const second = await quote();
    const id = crypto.randomUUID();
    await withAdmin(env, async (c) => {
      await c.query(`insert into app.sales_quotation_line
        (id,company_id,quotation_id,line_no,item_id,quantity,unit_price,tax_amount_krw)
        values ($1,$2,$3,1,$4,1.5,6000000000000001,1)`, [id, env.seed.companyAId, first, env.seed.itemId]);
      await expectTotals(first, '9000000000000002', '1');
      await c.query('begin');
      await c.query('update app.sales_quotation_line set quantity=1 where id=$1', [id]);
      const inside = await c.query('select total_supply_krw from app.sales_quotation where id=$1', [first]);
      expect(inside.rows[0].total_supply_krw).toBe('6000000000000001');
      await c.query('rollback');
      await expectTotals(first, '9000000000000002', '1');
      await c.query('update app.sales_quotation_line set quotation_id=$1 where id=$2', [second, id]);
      await expectTotals(first, '0', '0');
      await expectTotals(second, '9000000000000002', '1');
      await c.query('delete from app.sales_quotation_line where id=$1', [id]);
      await expectTotals(second, '0', '0');
    });
  });

  it('동시 라인 추가 두 건의 합계가 유실되지 않는다', async () => {
    const id = await quote();
    const c1 = new Client({ ...adminConfig, database: env.testDbName });
    const c2 = new Client({ ...adminConfig, database: env.testDbName });
    await c1.connect();
    await c2.connect();
    const sql = `insert into app.sales_quotation_line
      (company_id,quotation_id,line_no,item_id,quantity,unit_price,tax_amount_krw)
      values ($1,$2,$3,$4,1,$5,$6)`;
    let pending: Promise<unknown> | undefined;
    try {
      await c1.query('begin');
      await c2.query('begin');
      await c2.query("set local lock_timeout='5s'");
      const pid = (await c2.query('select pg_backend_pid() as pid')).rows[0].pid;
      await c1.query(sql, [env.seed.companyAId, id, 1, env.seed.itemId, 10000, 1000]);
      pending = c2.query(sql, [env.seed.companyAId, id, 2, env.seed.itemId, 20000, 2000]).catch((e) => e);
      await withAdmin(env, async (monitor) => {
        const deadline = Date.now() + 4000;
        while (true) {
          const state = await monitor.query('select cardinality(pg_blocking_pids($1)) as n', [pid]);
          if (state.rows[0].n > 0) break;
          if (Date.now() > deadline) throw new Error('두 번째 쓰기가 헤더 잠금에 도달하지 않음');
          await new Promise((resolve) => setTimeout(resolve, 20));
        }
      });
      await c1.query('commit');
      expect(await pending).not.toBeInstanceOf(Error);
      await c2.query('commit');
      await expectTotals(id, '30000', '3000');
    } finally {
      await c1.query('rollback');
      await pending;
      await c2.query('rollback');
      await c1.end();
      await c2.end();
    }
  });
});
