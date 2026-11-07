import { seedTestData } from './seed';
import { createTestToken, makeReq } from './pgr3_0_fixture';
import { seedCostConfig, type CostEnv } from './pgr5_costing_env';

export async function peerCostEnv(env: CostEnv): Promise<CostEnv> {
  const seed = await seedTestData(env.admin);
  const bom = await seedCostConfig(env.admin, seed);
  return { ...env, seed, bom, token: await createTestToken(seed.userAId) };
}

export async function readCost(env: CostEnv, id?: string, options: {
  token?: string; branch?: string | null; month?: string;
} = {}) {
  const request = makeReq({ method: 'GET', url: `/api/v2/engines/costing${id ? `/${id}` : ''}`,
    token: options.token ?? env.token, companyId: env.seed.companyAId,
    search: options.month ? { month: options.month } : undefined });
  const branch = options.branch === undefined ? env.seed.branchAId : options.branch;
  if (branch) request.headers.set('x-branch-id', branch);
  if (id) {
    const { GET } = await import('../../../src/app/api/v2/engines/costing/[id]/route');
    return GET(request, { params: Promise.resolve({ id }) });
  }
  const { GET } = await import('../../../src/app/api/v2/engines/costing/route');
  return GET(request);
}
