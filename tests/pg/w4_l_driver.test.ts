import crypto from 'node:crypto';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { GET as read } from '../../src/app/api/v2/logistics/driver/[token]/route';
import { POST as complete } from '../../src/app/api/v2/logistics/driver/[token]/complete/route';
import { POST as create } from '../../src/app/api/v2/logistics/dispatch/route';
import { POST as release } from '../../src/app/api/v2/logistics/dispatch/[id]/release/route';
import { createTestToken } from './fixtures/pgr3_0_fixture';
import { todayKst } from '../../src/server/time/kstDate';
import { closeLogistics, logisticsCounts, logisticsRequest, openLogistics, type LogisticsEnv } from './fixtures/w4_l_env';
import { seedDispatch, seedShipped } from './fixtures/w4_l_seed';

describe('W4 배차·기사 HTTP+PG 경계 (C 제한 principal 미합류)', () => {
  let env: LogisticsEnv;
  let seeded: Awaited<ReturnType<typeof seedDispatch>>;
  let shipmentId: string;
  const capability = crypto.randomBytes(32).toString('base64url');
  const params = { params: Promise.resolve({ token: capability }) };
  beforeAll(async () => {
    env = await openLogistics();
    seeded = await seedDispatch(env);
    shipmentId = await seedShipped(env);
  });
  afterAll(async () => { await closeLogistics(env); });

  it('공개 principal 없는 링크를 직원 권한으로 조회하거나 완료하지 않는다', async () => {
    const before = await logisticsCounts(env);
    const response = await read(logisticsRequest(env, `/api/v2/logistics/driver/${capability}`), params);
    expect(response.status).toBe(503);
    expect(await response.json()).toEqual({ error: { code: 'LOGISTICS_DRIVER_PRINCIPAL_REQUIRED',
      message: '필수 서버 계약이 아직 연결되지 않았습니다' } });
    const key = crypto.randomUUID();
    const body = { action: 'DELIVERED', file_id: crypto.randomUUID() };
    const responses = await Promise.all([0, 1].map(() => complete(logisticsRequest(env,
      `/api/v2/logistics/driver/${capability}/complete`, body, key), params)));
    expect(responses.map(result => result.status)).toEqual([503, 503]);
    expect(await logisticsCounts(env)).toEqual(before);
    const dispatch = await env.admin.query('SELECT status,row_version FROM app.dispatch_sheet WHERE id=$1', [seeded.dispatchId]);
    expect(dispatch.rows).toEqual([{ status: 'DRAFT', row_version: '1' }]);
  });

  it('무인증·다른 회사·권한 없는 JWT는 링크가 있어도 거부한다', async () => {
    const before = await logisticsCounts(env);
    const url = `/api/v2/logistics/driver/${capability}`;
    const anonymous = logisticsRequest(env, url);
    anonymous.headers.delete('authorization');
    expect((await read(anonymous, params)).status).toBe(401);
    const otherCompany = logisticsRequest(env, url);
    otherCompany.headers.set('x-company-id', env.seed.companyBId);
    expect((await read(otherCompany, params)).status).toBe(403);
    const noPermission = logisticsRequest(env, url);
    noPermission.headers.set('authorization', `Bearer ${await createTestToken(env.seed.userNoPermId)}`);
    expect((await read(noPermission, params)).status).toBe(403);
    expect(await logisticsCounts(env)).toEqual(before);
  });

  it('완료 입력은 임의 배차·회사·허용하지 않은 동작·키 누락을 거부한다', async () => {
    const before = await logisticsCounts(env);
    const url = `/api/v2/logistics/driver/${capability}/complete`;
    const body = { action: 'DELIVERED', file_id: crypto.randomUUID() };
    for (const extra of [{ dispatch_id: seeded.dispatchId }, { company_id: env.seed.companyBId }, { action: 'CANCELLED' }]) {
      expect((await complete(logisticsRequest(env, url, { ...body, ...extra }), params)).status).toBe(400);
    }
    const missingKey = logisticsRequest(env, url, body);
    missingKey.headers.delete('idempotency-key');
    expect((await complete(missingKey, params)).status).toBe(400);
    expect(await logisticsCounts(env)).toEqual(before);
  });

  it('배차 귀속과 잘못된 기사 UUID를 검증한 뒤 공유 연결 부재를 차단한다', async () => {
    const body = { driver_id: seeded.driverId, vehicle_id: seeded.vehicleId,
      dispatch_date: todayKst(), shipment_ids: [shipmentId] };
    const before = await logisticsCounts(env);
    const response = await create(logisticsRequest(env, '/api/v2/logistics/dispatch', body));
    expect(response.status).toBe(503);
    expect((await response.json()).error.code).toBe('LOGISTICS_DISPATCH_CONTRACT_REQUIRED');
    expect((await create(logisticsRequest(env, '/api/v2/logistics/dispatch',
      { ...body, driver_id: crypto.randomUUID() }))).status).toBe(404);
    expect(await logisticsCounts(env)).toEqual(before);
  });

  it('배차 출발의 행 버전과 상태를 잠금 안에서 확인한다', async () => {
    const id = seeded.dispatchId;
    const before = await logisticsCounts(env);
    const stale = await release(logisticsRequest(env, `/api/v2/logistics/dispatch/${id}/release`, { row_version: '2' }),
      { params: Promise.resolve({ id }) });
    expect(stale.status).toBe(409);
    const response = await release(logisticsRequest(env, `/api/v2/logistics/dispatch/${id}/release`, { row_version: '1' }),
      { params: Promise.resolve({ id }) });
    expect(response.status).toBe(200);
    expect((await response.json()).dispatch.status).toBe('RELEASED');
    const after = await logisticsCounts(env);
    expect(after.shipments).toBe(before.shipments);
    expect(after.movements).toBe(before.movements);
    expect(after.journals).toBe(before.journals);
    const row = await env.admin.query('SELECT status,row_version FROM app.dispatch_sheet WHERE id=$1', [id]);
    expect(row.rows).toEqual([{ status: 'RELEASED', row_version: '2' }]);
  });
});
