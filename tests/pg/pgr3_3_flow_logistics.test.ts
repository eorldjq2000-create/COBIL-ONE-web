import { describe, it, expect, beforeAll, afterAll } from 'vitest';
import {
  initR3Db,
  cleanupR3Db,
  registerLane,
  sql,
  R3Env,
} from './fixtures/pgr3_3_seed';
import { expectReadOnlyPost, makeApi } from './fixtures/pgr3_3_flow';

describe('PGR3-3 8절 물류: 배송 문서 흐름', () => {
  let env: R3Env;
  beforeAll(async () => {
    registerLane();
    env = await initR3Db(['shipment']);
  });
  afterAll(() => cleanupR3Db(env));

  it('shipments 는 readOnly: POST 405, 쓰기 0건 (출하·수불은 전용 API에서만 변경)', async () => {
    await expectReadOnlyPost(env, 'shipments', 'shipment', {
      tracking_no: 'TRK-0',
    });
  });

  it('drivers: 연락처 암호문(phone_ciphertext)은 응답 어디에도 없다', async () => {
    const api = makeApi(env.tokenA, env.seed.companyAId);
    const res = await api.create('drivers', { name: '홍길동' });
    expect(res.status).toBe(201);
    const created = await res.json();
    expect(created).not.toHaveProperty('phone_ciphertext');
    await sql(
      env,
      `UPDATE app.driver SET phone_ciphertext = '\\xdeadbeef' WHERE id = $1`,
      [created.id]
    );
    const one = await (await api.get('drivers', created.id)).json();
    expect(one).not.toHaveProperty('phone_ciphertext');
    const list = await (await api.list('drivers')).json();
    expect(list.rows).toHaveLength(1);
    expect(list.rows[0]).not.toHaveProperty('phone_ciphertext');
  });
});
