import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { POST as transition } from '../../src/app/api/v2/r/[resource]/[id]/transition/route';
import { POST as create } from '../../src/app/api/v2/r/[resource]/route';
import { closeW4, initW4, request, type W4Env } from './fixtures/w4_n_env';
import { seedExecution } from './fixtures/w4_n_seed';

describe('W4 production execution HTTP + isolated PostgreSQL', () => {
  let env: W4Env;
  beforeAll(async () => { env = await initW4(); });
  afterAll(async () => { await closeW4(env); });

  it('cannot complete an order without posting materials, outputs and costs', async () => {
    const sc = await seedExecution(env);
    const response = await transition(request(env, `r/production-orders/${sc.order}/transition`, {
      from: 'IN_PROGRESS', to: 'COMPLETED',
    }), { params: Promise.resolve({ resource: 'production-orders', id: sc.order }) });
    expect(response.status).toBeGreaterThanOrEqual(400);
    const row = (await env.db.query('SELECT status FROM app.production_order WHERE id=$1', [sc.order])).rows[0];
    expect(row.status).toBe('IN_PROGRESS');
  });

  it('cannot inject actual material quantities through generic CRUD', async () => {
    const sc = await seedExecution(env);
    const response = await create(request(env, 'r/production-materials', {
      production_order_id: sc.order, item_id: env.seed.itemId,
      planned_quantity: '10', actual_quantity: '10',
    }), { params: Promise.resolve({ resource: 'production-materials' }) });
    expect(response.status).toBe(405);
    const count = await env.db.query('SELECT count(*)::int AS n FROM app.production_material WHERE production_order_id=$1', [sc.order]);
    expect(count.rows[0].n).toBe(0);
  });

  it('cannot add operations to an approved routing via generic CRUD', async () => {
    const routing = (await env.db.query(`INSERT INTO app.routing
      (company_id,branch_id,code,revision,status) VALUES ($1,$2,'LOCKED','1','RELEASED') RETURNING id`,
    [env.seed.companyAId, env.seed.branchAId])).rows[0].id;
    const response = await create(request(env, 'r/routing-operations', {
      routing_id: routing, sequence_no: 1, operation_code: 'BYPASS',
    }), { params: Promise.resolve({ resource: 'routing-operations' }) });
    expect(response.status).toBe(405);
    expect((await env.db.query('SELECT count(*)::int AS n FROM app.routing_operation WHERE routing_id=$1', [routing])).rows[0].n).toBe(0);
  });
});
