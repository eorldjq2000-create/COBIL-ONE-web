import { describe, it, expect, beforeAll, afterAll } from 'vitest';
import { z } from 'zod';
import {
  initTestDb,
  cleanupTestDb,
  createTestToken,
  makeReq,
  TestEnv,
} from './fixtures/pgr3_0_fixture';
import { registerResources, getResource } from '../../src/server/resources';
import { GET as getList } from '../../src/app/api/v2/r/[resource]/route';

describe('PGR3-0c: status 없는 테이블(uom) 목록 조회', () => {
  let env: TestEnv;
  let tokenA: string;

  beforeAll(async () => {
    env = await initTestDb('pgr3_0c_status');
    tokenA = await createTestToken(env.seed.userAId);

    if (!getResource('test-uom-pgr3-0c')) {
      registerResources([
        {
          name: 'test-uom-pgr3-0c',
          table: 'uom',
          resourceType: 'party',
          module: 'I',
          readOnly: true,
          createSchema: z.object({}).strict(),
          listColumns: ['code', 'name', 'dimension'],
        },
      ]);
    }
  });

  afterAll(async () => {
    await cleanupTestDb(env.testDbName);
  });

  it('status 열이 없는 uom 자원 목록 조회 시 200 반환 및 status 열 미포함', async () => {
    const req = makeReq({
      method: 'GET',
      url: '/api/v2/r/test-uom-pgr3-0c',
      token: tokenA,
      companyId: env.seed.companyAId,
    });
    const res = await getList(req, {
      params: Promise.resolve({ resource: 'test-uom-pgr3-0c' }),
    });

    expect(res.status).toBe(200);
    const body = await res.json();
    expect(body.rows.length).toBeGreaterThanOrEqual(1);
    const uom = body.rows.find((r: any) => r.code === 'EA');
    expect(uom).toBeDefined();
    expect(uom.code).toBe('EA');
    expect(uom.name).toBe('개');
    expect(uom.dimension).toBe('QUANTITY');
    expect('status' in uom).toBe(false);
  });
});
