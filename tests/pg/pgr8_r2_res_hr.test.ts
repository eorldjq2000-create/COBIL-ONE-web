import { describe, it, expect, beforeAll, afterAll } from 'vitest';
import { initR8R2Db, cleanupR8R2Db, R8R2Env } from './fixtures/pgr8_r2_fixture';
import { api } from './fixtures/pgr3_7_helper';

describe('PGR8-R2: 인사(HR) 자원·열 보강 검증', () => {
  let env: R8R2Env;
  let evalId: string;

  beforeAll(async () => {
    env = await initR8R2Db();
  });

  afterAll(async () => {
    await cleanupR8R2Db(env?.testDbName);
  });

  it('1. evaluations: 업적·역량 점수, 평가자 유형, MBO 3단계 점수·상태 생성 및 목록/단건 확인', async () => {
    const res = await api.create('evaluations', {
      token: env.tokenA,
      companyId: env.seed.companyAId,
      body: {
        cycle_id: env.ids.cycle,
        employee_id: env.ids.employee,
        evaluator_id: env.seed.memberAId,
        score: '95.0000',
        result_snapshot: { secret_comment: '대외비 평가의견' },
        achievement_score: '48.50',
        competency_score: '46.50',
        evaluator_type: 'MANAGER',
        self_score: '45.00',
        manager_score: '48.00',
        executive_score: '50.00',
        weighted_total_score: '48.50',
        grade: 'A',
        mbo_status: 'SELF_PENDING',
      },
    });
    expect(res.status).toBe(201);
    evalId = res.body.id;
    expect(res.body.achievement_score).toBe('48.50');
    expect(res.body.competency_score).toBe('46.50');
    expect(res.body.evaluator_type).toBe('MANAGER');
    expect(res.body.self_score).toBe('45.00');
    expect(res.body.manager_score).toBe('48.00');
    expect(res.body.executive_score).toBe('50.00');
    expect(res.body.weighted_total_score).toBe('48.50');
    expect(res.body.grade).toBe('A');
    expect(res.body.mbo_status).toBe('SELF_PENDING');
    expect(res.body.result_snapshot).toBeUndefined();

    const getRes = await api.get('evaluations', {
      token: env.tokenA,
      companyId: env.seed.companyAId,
      id: evalId,
    });
    expect(getRes.status).toBe(200);
    expect(getRes.body.achievement_score).toBe('48.50');
    expect(getRes.body.result_snapshot).toBeUndefined();

    const listRes = await api.list('evaluations', {
      token: env.tokenA,
      companyId: env.seed.companyAId,
      search: { evaluator_type: 'MANAGER', mbo_status: 'SELF_PENDING' },
    });
    expect(listRes.status).toBe(200);
    expect(listRes.body.rows.some((r: any) => r.id === evalId)).toBe(true);
    expect(listRes.body.rows.find((r: any) => r.id === evalId)).toMatchObject({
      achievement_score: '48.50', competency_score: '46.50', evaluator_type: 'MANAGER',
      self_score: '45.00', manager_score: '48.00', executive_score: '50.00',
      weighted_total_score: '48.50', grade: 'A', mbo_status: 'SELF_PENDING',
    });
    expect(listRes.body.rows[0].result_snapshot).toBeUndefined();

    const other = await api.get('evaluations', {
      token: env.tokenB,
      companyId: env.seed.companyBId,
      id: evalId,
    });
    expect(other.status).toBe(404);

    const badTrans = await api.transition('evaluations', {
      token: env.tokenA,
      companyId: env.seed.companyAId,
      id: evalId,
      body: { from: 'DRAFT', to: 'FINALIZED' },
    });
    expect(badTrans.status).toBe(400);
  });

});
