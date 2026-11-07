import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { registerResources } from '../../src/server/resources';
import { productionplanningResources } from '../../src/server/resources/domains/production_planning';
import { GET as genericGet } from '../../src/app/api/v2/r/[resource]/[id]/route';
import { GET as genericList } from '../../src/app/api/v2/r/[resource]/route';
import { POST } from '../../src/app/api/v2/engines/crp/run/route';
import { initCrpEnv, closeCrpEnv, scenario, request, bodyFor, type CrpEnv } from './fixtures/pgr5_crp_env';

describe('PGR5 CRP generic resource privacy', () => {
  let env: CrpEnv;
  beforeAll(async () => {
    registerResources(productionplanningResources);
    env = await initCrpEnv();
  });
  afterAll(async () => { await closeCrpEnv(env); });

  it('hides the saved calculation inputs through the existing generic detail endpoint', async () => {
    const sc = await scenario(env);
    const result = await POST(request(env, sc, bodyFor(sc)));
    expect(result.status).toBe(201);
    const { id } = await result.json();
    const detail = await genericGet(request(env, sc, undefined, { method: 'GET', path: id }),
      { params: Promise.resolve({ resource: 'crp-runs', id }) });
    expect(detail.status).toBe(200);
    expect(await detail.json()).not.toHaveProperty('input_snapshot');
  });

  it('hides the saved calculation inputs through the existing generic list endpoint', async () => {
    const sc = await scenario(env);
    const result = await POST(request(env, sc, bodyFor(sc)));
    expect(result.status).toBe(201);
    const { id } = await result.json();
    const listRequest = new Request(`http://localhost/api/v2/r/crp-runs?mrp_run_id=${sc.mrpId}`, {
      headers: request(env, sc, undefined, { method: 'GET' }).headers,
    });
    const list = await genericList(listRequest,
      { params: Promise.resolve({ resource: 'crp-runs' }) });
    expect(list.status).toBe(200);
    const { rows } = await list.json();
    expect(rows).toHaveLength(1);
    expect(rows[0]).toMatchObject({ id, mrp_run_id: sc.mrpId, status: 'CALCULATED' });
    expect(rows[0]).not.toHaveProperty('input_snapshot');
  });
});
