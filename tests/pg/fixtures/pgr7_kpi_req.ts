import type { KpiEnv } from './pgr7_kpi_env';

export function kpiRequest(
  env: KpiEnv,
  path: string,
  options: {
    token?: string;
    companyId?: string;
    branchId?: string | null;
  } = {}
): Request {
  const headers: Record<string, string> = {
    authorization: `Bearer ${options.token ?? env.tokenA}`,
    'x-company-id': options.companyId ?? env.seed.companyAId,
  };
  if (options.branchId) {
    headers['x-branch-id'] = options.branchId;
  }
  return new Request(`http://localhost/api/v2/analytics/${path}`, {
    method: 'GET',
    headers,
  });
}
