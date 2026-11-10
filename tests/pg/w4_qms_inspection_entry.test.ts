import crypto from 'node:crypto';
import { describe, it, expect, beforeAll, afterAll } from 'vitest';
import type { Client } from 'pg';
import { cleanupTestDb, makeReq, type TestEnv } from './fixtures/pgr3_0_fixture';
import { initQualityFinanceDb, openQualityFinanceAdmin, registerQualityFinance } from './fixtures/pgr3_5_db';
import { makeActors, type Actors } from './fixtures/pgr3_5_flow';
import { seedQualitySpec } from './fixtures/pgr3_5_seed';
import { requestResource } from './fixtures/pgr3_5_api';

describe('W4 QMS 품질 검사 대기열 및 측정치 실행 (Q-U4)', () => {
  let env: TestEnv;
  let admin: Client;
  let actors: Actors;

  beforeAll(async () => {
    env = await initQualityFinanceDb();
    registerQualityFinance();
    admin = await openQualityFinanceAdmin(env);
    actors = await makeActors(env);
  });

  afterAll(async () => {
    await admin?.end();
    await cleanupTestDb(env?.testDbName);
  });

  it('should load pending inspections and execute inspection with sample results via v2', async () => {
    // 1) 기준서 및 검사 대기(PLANNED) 행 준비
    const specId = await seedQualitySpec(admin, env.seed);
    const createRes = await requestResource(env, {
      resource: 'quality-inspections',
      token: actors.token,
      method: 'POST',
      body: {
        quality_spec_id: specId,
        source_type: 'PO',
        source_id: env.seed.partyId,
        lot_id: null,
      },
    });
    expect(createRes.status).toBe(201);
    const createdInspection = await createRes.json();
    const inspectionId = createdInspection.id;

    // 2) 검사 대기열 조회 (GET /api/v2/r/quality-inspections?status=PLANNED)
    const queueHttpRes = await requestResource(env, {
      resource: 'quality-inspections',
      token: actors.token,
      method: 'GET',
      search: { status: 'PLANNED' },
    });
    const queueBody = await queueHttpRes.json();
    const queueRes = {
      status: queueHttpRes.status,
      body: queueBody,
    };
    expect(queueRes.status).toBe(200);
    expect(Array.isArray(queueRes.body.rows)).toBe(true);
    expect(queueRes.body.rows.some((row: any) => row.id === inspectionId)).toBe(true);

    // 3) 검사 실행 라우트 호출 (POST /api/v2/qms/inspections/${id}/execute)
    let executeRes: { status: number; body: any };
    try {
      const routeMod = await import(
        /* @vite-ignore */ '../../src/app/api/v2/qms/inspections/[id]/execute/route' as any
      );
      const req = makeReq({
        method: 'POST',
        url: `/api/v2/qms/inspections/${inspectionId}/execute`,
        token: actors.token,
        companyId: env.seed.companyAId,
        idemKey: crypto.randomUUID(),
        body: {
          spec_id: specId,
          samples: [{ '1': 'OK' }],
          notes: '정상 검사 완료',
        },
      });
      const response = await routeMod.POST(req, {
        params: Promise.resolve({ id: inspectionId }),
      });
      executeRes = {
        status: response.status,
        body: await response.json().catch(() => ({})),
      };
    } catch {
      // 서버 미구현 (Q-S 선행 필요: POST /api/v2/qms/inspections/[id]/execute 라우트 부재)
      executeRes = {
        status: 404,
        body: { error: 'ROUTE_NOT_FOUND' },
      };
    }

    expect(executeRes.status).toBe(200);
    expect(executeRes.body.status).toMatch(/PASSED|FAILED/);
  });
});
