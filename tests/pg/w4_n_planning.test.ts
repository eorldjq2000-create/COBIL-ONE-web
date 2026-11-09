import { randomUUID } from 'node:crypto';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { POST as create } from '../../src/app/api/v2/r/[resource]/route';
import { POST as bom } from '../../src/app/api/v2/production/bom-routing/route';
import { POST as planning } from '../../src/app/api/v2/production/forecast-mps/route';
import { POST as mrp } from '../../src/app/api/v2/engines/mrp/run/route';
import { POST as recommendation } from '../../src/app/api/v2/production/recommendations/route';
import { GET as overview } from '../../src/app/api/v2/production/overview/route';
import { closeW4, initW4, request, type W4Env } from './fixtures/w4_n_env';
import { bomDraft, forecastDraft } from './fixtures/w4_n_seed';

describe('W4 planning aggregate boundaries HTTP + PostgreSQL', () => {
  let env: W4Env;
  let part: string;
  beforeAll(async () => {
    env = await initW4();
    part = (await env.db.query(`INSERT INTO app.item (company_id,sku,name,base_uom_id,status)
      VALUES ($1,'PART','Part',$2,'ACTIVE') RETURNING id`, [env.seed.companyAId, env.seed.uomId])).rows[0].id;
  });
  afterAll(async () => { await closeW4(env); });

  it.each([
    ['bom-components', { bom_id: randomUUID(), component_item_id: randomUUID(), quantity: '1' }],
    ['wip-events', { production_order_id: randomUUID(), event_type: 'WIP', amount_krw: '100', occurred_at: '2026-11-01T00:00:00Z', source_type: 'SRC', source_id: randomUUID() }],
    ['subcontract-order-lines', { subcontract_order_id: randomUUID(), item_id: randomUUID(), quantity: '1' }],
    ['eco-impacts', { eco_id: randomUUID(), resource_type: 'ITEM', resource_id: randomUUID(), impact: {} }],
  ])('blocks generic child creation: %s', async (resource, body) => {
    const response = await create(request(env, `r/${resource}`, body), {
      params: Promise.resolve({ resource }),
    });
    expect(response.status).toBe(405);
  });

  it('saves BOM header and components once, rejects cycles and stale edits', async () => {
    const input = { ...bomDraft(env), components: [{ id: randomUUID(), component_item_id: part, quantity: '2' }] };
    const key = randomUUID();
    const response = await bom(request(env, 'production/bom-routing', input, { key }));
    expect(response.status).toBe(201);
    const body = await response.json();
    const replay = await bom(request(env, 'production/bom-routing', input, { key }));
    expect(replay.status).toBe(201);
    expect(await replay.json()).toEqual(body);
    expect((await env.db.query('SELECT count(*)::int AS n FROM app.bom_component WHERE bom_id=$1', [input.id])).rows[0].n).toBe(1);
    expect((await bom(request(env, 'production/bom-routing', { ...input, revision: 'DIFFERENT' }, { key }))).status).toBe(409);
    expect((await bom(request(env, 'production/bom-routing', { ...input, row_version: '999' }))).status).toBe(409);
    const cycle = { ...bomDraft(env), item_id: part, components: [
      { id: randomUUID(), component_item_id: env.seed.itemId, quantity: '1' },
    ] };
    expect((await bom(request(env, 'production/bom-routing', cycle))).status).toBe(409);
    expect((await env.db.query('SELECT id FROM app.bom WHERE id=$1', [cycle.id])).rowCount).toBe(0);
  });

  it('rechecks authorization before replay and rejects scope encodings without internal errors', async () => {
    const input = forecastDraft(env);
    const key = randomUUID();
    expect((await planning(request(env, 'production/forecast-mps', input, { key }))).status).toBe(201);
    expect((await planning(request(env, 'production/forecast-mps', input, { key, token: env.noPermToken }))).status).toBe(403);
    for (const branch of ['HQ', 'ALL', '%2C', `${env.seed.branchAId},${randomUUID()}`, '']) {
      expect((await planning(request(env, 'production/forecast-mps', input, { branch }))).status).toBe(400);
    }
    expect((await planning(request(env, 'production/forecast-mps', forecastDraft(env), {
      company: env.seed.companyAId.toUpperCase(), branch: env.seed.branchAId.toUpperCase(),
    }))).status).toBe(201);
    expect((await planning(request(env, 'production/forecast-mps', input, { token: '' }))).status).toBe(401);
    expect((await planning(request(env, 'production/forecast-mps', input, { token: env.otherToken }))).status).toBe(403);
  });

  it('persists forecast/MPS, freezes rows, executes and versions real MRP with UUID links', async () => {
    const input = forecastDraft(env);
    const saved = await planning(request(env, 'production/forecast-mps', input));
    expect(saved.status).toBe(201);
    let header = (await saved.json()).header;
    for (const action of ['calculate', 'confirm']) {
      const response = await planning(request(env, 'production/forecast-mps', {
        action, kind: 'FORECAST', id: input.id, row_version: header.row_version,
      }));
      expect(response.status).toBe(201);
      header = (await response.json()).header;
    }
    expect(header.status).toBe('FROZEN');
    expect((await planning(request(env, 'production/forecast-mps', { ...input, row_version: header.row_version }))).status).toBe(409);
    const mps = { action: 'save_mps', id: randomUUID(), version_no: randomUUID(), forecast_id: input.id,
      horizon_start: '2026-11-01', horizon_end: '2026-11-30', items: [
        { id: randomUUID(), item_id: part, uom_id: env.seed.uomId, bucket_date: '2026-11-09', planned_quantity: '10' },
      ] };
    const created = await planning(request(env, 'production/forecast-mps', mps));
    expect(created.status).toBe(201);
    header = (await created.json()).header;
    for (const action of ['calculate', 'confirm']) {
      const response = await planning(request(env, 'production/forecast-mps', {
        action, kind: 'MPS', id: mps.id, row_version: header.row_version,
      }));
      expect(response.status).toBe(201);
      header = (await response.json()).header;
    }
    const key = randomUUID();
    const executed = await mrp(request(env, 'engines/mrp/run', { mps_plan_id: mps.id }, { key }));
    expect(executed.status).toBe(201);
    const run = (await executed.json()).run;
    expect(run.mps_plan_id).toBe(mps.id);
    expect((await mrp(request(env, 'engines/mrp/run', { mps_plan_id: mps.id }, { key }))).status).toBe(201);
    const next = await mrp(request(env, 'engines/mrp/run', { mps_plan_id: mps.id, previous_run_id: run.id }));
    expect(next.status).toBe(201);
    expect((await next.json()).run.previous_run_id).toBe(run.id);
    const requirements = (await env.db.query('SELECT id,row_version::text FROM app.mrp_requirement WHERE mrp_run_id=$1', [run.id])).rows;
    expect(requirements.length).toBe(1);
    expect((await recommendation(request(env, 'production/recommendations', {
      action: 'convert', requirement_id: requirements[0].id, row_version: requirements[0].row_version, destination: 'PURCHASE',
    }))).status).toBe(409);
    const runVersion = (await env.db.query('SELECT row_version::text FROM app.mrp_run WHERE id=$1', [run.id])).rows[0].row_version;
    const confirmed = await recommendation(request(env, 'production/recommendations', { action: 'confirm_mrp', id: run.id, row_version: runVersion }));
    expect(confirmed.status).toBe(201);
    const before = (await env.db.query('SELECT count(*)::int AS n FROM app.purchase_requisition')).rows[0].n;
    const blocked = await recommendation(request(env, 'production/recommendations', {
      action: 'convert', requirement_id: requirements[0].id, row_version: requirements[0].row_version, destination: 'PURCHASE',
    }));
    expect(blocked.status).toBe(503);
    expect((await blocked.json()).error.code).toBe('PURCHASE_CONVERSION_NOT_INTEGRATED');
    expect((await env.db.query('SELECT count(*)::int AS n FROM app.purchase_requisition')).rows[0].n).toBe(before);
    expect((await planning(request(env, 'production/forecast-mps', {
      ...mps, id: randomUUID(), version_no: randomUUID(), items: [{ ...mps.items[0], id: randomUUID() }],
    }))).status).toBe(409);
    const summary = await overview(request(env, 'production/overview?starts_on=2026-11-01&ends_on=2026-11-30'));
    expect(summary.status).toBe(200);
    expect((await summary.json()).summary.planned_quantity).toBe('10.000000');
  });

  it('rolls back a header on wrong child ownership and duplicate bucket input', async () => {
    const first = forecastDraft(env);
    expect((await planning(request(env, 'production/forecast-mps', first))).status).toBe(201);
    const other = { ...forecastDraft(env), buckets: first.buckets };
    expect((await planning(request(env, 'production/forecast-mps', other))).status).toBe(409);
    expect((await env.db.query('SELECT id FROM app.demand_forecast WHERE id=$1', [other.id])).rowCount).toBe(0);
    const duplicate = { ...forecastDraft(env), buckets: [first.buckets[0], { ...first.buckets[0], id: randomUUID() }] };
    expect((await planning(request(env, 'production/forecast-mps', duplicate))).status).toBe(409);
    expect((await env.db.query('SELECT id FROM app.demand_forecast WHERE id=$1', [duplicate.id])).rowCount).toBe(0);
  });
});
