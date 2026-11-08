import crypto from 'node:crypto';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { POST as queue } from '../../src/app/api/v2/logistics/parcel/route';
import { POST as retry } from '../../src/app/api/v2/logistics/parcel/[id]/retry/route';
import { POST as close } from '../../src/app/api/v2/logistics/freight/[id]/close/route';
import { POST as cancel } from '../../src/app/api/v2/r/[resource]/[id]/cancel/route';
import { PATCH as patch } from '../../src/app/api/v2/r/[resource]/[id]/route';
import { GET as overview } from '../../src/app/api/v2/logistics/overview/route';
import { todayKst } from '../../src/server/time/kstDate';
import { closeLogistics, logisticsCounts, logisticsRequest, openLogistics, type LogisticsEnv } from './fixtures/w4_l_env';
import { seedShipped } from './fixtures/w4_l_seed';

describe('W4 택배·운임 HTTP+PG 경계 (실행기·F 미합류)', () => {
  let env: LogisticsEnv;
  let shipmentId: string;
  let contractId: string;
  beforeAll(async () => {
    env = await openLogistics();
    shipmentId = await seedShipped(env);
    const carrierId = crypto.randomUUID();
    contractId = crypto.randomUUID();
    await env.admin.query(`INSERT INTO app.carrier(id,company_id,party_id,code) VALUES ($1,$2,$3,'W4')`,
      [carrierId, env.seed.companyAId, env.seed.partyId]);
    await env.admin.query(`UPDATE app.shipment SET carrier_id=$1 WHERE id=$2`, [carrierId, shipmentId]);
    await env.admin.query(`INSERT INTO app.parcel_contract(id,company_id,carrier_id,contract_code,starts_on)
      VALUES ($1,$2,$3,'W4',CURRENT_DATE)`, [contractId, env.seed.companyAId, carrierId]);
  });
  afterAll(async () => { await closeLogistics(env); });

  it('확정 운임의 범용 취소·금액 변경을 거부하고 원문을 보존한다', async () => {
    const id = crypto.randomUUID();
    await env.admin.query(`INSERT INTO app.freight_cost(id,company_id,shipment_id,amount_krw,cost_type,status)
      VALUES ($1,$2,$3,1000,'DELIVERY','CONFIRMED')`, [id, env.seed.companyAId, shipmentId]);
    const before = await logisticsCounts(env);
    const params = { params: Promise.resolve({ resource: 'freight-costs', id }) };
    const cancelled = await cancel(logisticsRequest(env, `/api/v2/r/freight-costs/${id}/cancel`, { reason: '정정' }), params);
    expect(cancelled.status).toBe(405);
    const request = logisticsRequest(env, `/api/v2/r/freight-costs/${id}`, { amount_krw: '1' });
    const changed = await patch(new Request(request, { method: 'PATCH' }), params);
    expect(changed.status).toBe(400);
    const row = await env.admin.query('SELECT amount_krw,status,cancelled_at FROM app.freight_cost WHERE id=$1', [id]);
    expect(row.rows).toEqual([{ amount_krw: '1000', status: 'CONFIRMED', cancelled_at: null }]);
    expect(await logisticsCounts(env)).toEqual(before);
  });

  it('마감 경합은 F 미합류 동안 비용·전표·멱등 성공을 하나도 만들지 않는다', async () => {
    const id = crypto.randomUUID();
    await env.admin.query(`INSERT INTO app.freight_cost(id,company_id,shipment_id,amount_krw,cost_type)
      VALUES ($1,$2,$3,2000,'DELIVERY')`, [id, env.seed.companyAId, shipmentId]);
    const before = await logisticsCounts(env);
    const responses = await Promise.all([0, 1].map(() => close(logisticsRequest(env,
      `/api/v2/logistics/freight/${id}/close`, { row_version: '1' }), { params: Promise.resolve({ id }) })));
    expect(responses.map(response => response.status)).toEqual([503, 503]);
    for (const response of responses) {
      expect((await response.json()).error.code).toBe('LOGISTICS_FREIGHT_JOURNAL_CONTRACT_REQUIRED');
    }
    const row = await env.admin.query('SELECT status,row_version FROM app.freight_cost WHERE id=$1', [id]);
    expect(row.rows).toEqual([{ status: 'ESTIMATED', row_version: '1' }]);
    expect(await logisticsCounts(env)).toEqual(before);
  });

  it('택배 동시 요청은 실행기 없는 QUEUED/발행 성공을 응답하지 않는다', async () => {
    const before = await logisticsCounts(env);
    const responses = await Promise.all([0, 1].map(() => queue(logisticsRequest(env,
      '/api/v2/logistics/parcel', { shipment_id: shipmentId, contract_id: contractId }))));
    expect(responses.map(response => response.status)).toEqual([503, 503]);
    for (const response of responses) {
      expect(await response.json()).toMatchObject({ error: { code: 'LOGISTICS_PARCEL_EXECUTOR_REQUIRED' } });
    }
    expect(await logisticsCounts(env)).toEqual(before);
  });

  it('재시도 차단은 FAILED·시도 횟수·외부 요청 식별자를 그대로 보존한다', async () => {
    const id = crypto.randomUUID();
    const externalKey = crypto.randomUUID();
    await env.admin.query(`INSERT INTO app.parcel_issue(id,company_id,shipment_id,external_key,issue_type,status,attempt_count)
      VALUES ($1,$2,$3,$4,'TIMEOUT','FAILED',2)`, [id, env.seed.companyAId, shipmentId, externalKey]);
    const before = await logisticsCounts(env);
    const response = await retry(logisticsRequest(env, `/api/v2/logistics/parcel/${id}/retry`, { row_version: '1' }),
      { params: Promise.resolve({ id }) });
    expect(response.status).toBe(503);
    const row = await env.admin.query('SELECT status,attempt_count,external_key FROM app.parcel_issue WHERE id=$1', [id]);
    expect(row.rows).toEqual([{ status: 'FAILED', attempt_count: 2, external_key: externalKey }]);
    expect(await logisticsCounts(env)).toEqual(before);
  });

  it('만료 계약과 존재하지 않는 운임을 거부한다', async () => {
    await env.admin.query(`UPDATE app.parcel_contract SET ends_on=CURRENT_DATE-1 WHERE id=$1`, [contractId]);
    const before = await logisticsCounts(env);
    const response = await queue(logisticsRequest(env, '/api/v2/logistics/parcel',
      { shipment_id: shipmentId, contract_id: contractId }));
    expect(response.status).toBe(409);
    const id = crypto.randomUUID();
    const missing = await close(logisticsRequest(env, `/api/v2/logistics/freight/${id}/close`, { row_version: '2' }),
      { params: Promise.resolve({ id }) });
    expect(missing.status).toBe(404);
    expect(await logisticsCounts(env)).toEqual(before);
  });

  it('KPI는 정밀 정수 합계와 허용된 출하 추적 열만 반환하며 조회는 쓰지 않는다', async () => {
    const before = await logisticsCounts(env);
    const response = await overview(logisticsRequest(env,
      `/api/v2/logistics/overview?starts_on=${todayKst()}&ends_on=${todayKst()}`));
    expect(response.status).toBe(200);
    const body = await response.json();
    expect(body.kpi).toMatchObject({ shipping: '1', freight_amount_krw: '1000', parcel_failures: '1' });
    expect(body.rows).toContainEqual(expect.objectContaining({ id: shipmentId, status: 'SHIPPED' }));
    expect(Object.keys(body.rows[0]).sort()).toEqual(['delivered_at', 'document_no', 'id', 'shipped_at', 'status']);
    expect(await logisticsCounts(env)).toEqual(before);
  });
});
