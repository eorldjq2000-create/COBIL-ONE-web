import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { randomUUID } from 'node:crypto';
import { GET as filingDetail } from '../../src/app/api/v2/engines/withholding/filing/[id]/route';
import { GET as yearEndDetail } from '../../src/app/api/v2/engines/withholding/year-end/[id]/route';
import { createW4Env, destroyW4Env, hrRequest, type W4Env } from './fixtures/w4_h_env';
import { seedEmployee } from './fixtures/w4_h_seed';
import { createTestToken } from './fixtures/pgr3_0_fixture';

describe('W4 sensitive HTTP boundaries with real PostgreSQL', () => {
  let env: W4Env;
  let filing: string;
  let settlement: string;
  beforeAll(async () => {
    env = await createW4Env();
    filing = randomUUID();
    settlement = randomUUID();
    const employee = await seedEmployee(env);
    await env.admin.query(`INSERT INTO app.withholding_filing
      (id,company_id,branch_id,document_no,period_month,input_snapshot,result_snapshot)
      VALUES ($1::uuid,$2,$3,$1::uuid::text,'2026-10-01',$4,$4)`,
    [filing, env.seed.companyAId, env.seed.branchAId, JSON.stringify({ private: 'W4_PRIVATE_SNAPSHOT' })]);
    await env.admin.query(`INSERT INTO app.year_end_settlement
      (id,company_id,branch_id,tax_year,employee_id,input_snapshot,result_snapshot,settlement_amount_krw)
      VALUES ($1,$2,$3,2026,$4,$5,$5,0)`,
    [settlement, env.seed.companyAId, env.seed.branchAId, employee, JSON.stringify({ private: 'W4_PRIVATE_SNAPSHOT' })]);
  });
  afterAll(async () => { await destroyW4Env(env); });

  const detail = async (kind: 'filing' | 'year-end', token?: string, branch?: string) => {
    const id = kind === 'filing' ? filing : settlement;
    return (kind === 'filing' ? filingDetail : yearEndDetail)(
      hrRequest(env, `engines/withholding/${kind}/${id}`, undefined, { token, branch }),
      { params: Promise.resolve({ id }) });
  };
  it.each(['filing', 'year-end'] as const)('returns only approved %s columns at AAL2', async kind => {
    const response = await detail(kind);
    expect(response.status).toBe(200);
    const body = await response.json();
    expect(body.data.id).toBe(kind === 'filing' ? filing : settlement);
    expect(body.data).not.toHaveProperty('input_snapshot');
    expect(body.data).not.toHaveProperty('result_snapshot');
    expect(body.data).not.toHaveProperty('employee_name');
    expect(JSON.stringify(body)).not.toContain('W4_PRIVATE_SNAPSHOT');
    expect(response.headers.get('cache-control')).toBe('private, no-store');
  });
  it.each(['filing', 'year-end'] as const)('denies AAL1 and no-permission %s reads', async kind => {
    const aal1 = await createTestToken(env.seed.userAId, { aal: 'aal1' });
    expect((await detail(kind, aal1)).status).toBe(403);
    expect((await detail(kind, env.deniedToken)).status).toBe(403);
    expect((await detail(kind, env.tokenB)).status).toBe(403);
  });
  it.each(['filing', 'year-end'] as const)('denies inspection %s reads before data access', async kind => {
    const id = kind === 'filing' ? filing : settlement;
    const request = hrRequest(env, `engines/withholding/${kind}/${id}`);
    request.headers.set('x-impersonation-session', randomUUID());
    expect((await (kind === 'filing' ? filingDetail : yearEndDetail)(request,
      { params: Promise.resolve({ id }) })).status).toBe(403);
  });
});
