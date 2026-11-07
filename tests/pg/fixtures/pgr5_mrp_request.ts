import { randomUUID } from 'node:crypto';
import type { MrpEnv } from './pgr5_mrp_env';

export function mrpRequest(env: MrpEnv, body: unknown, options: {
  token?: string; companyId?: string; branchId?: string | null;
  key?: string; method?: string; path?: string;
} = {}) {
  const method = options.method ?? 'POST';
  const headers: Record<string, string> = {
    authorization: `Bearer ${options.token ?? env.token}`,
    'x-company-id': options.companyId ?? env.seed.companyAId,
  };
  if (options.branchId) headers['x-branch-id'] = options.branchId;
  if (method === 'POST') {
    headers['idempotency-key'] = options.key ?? randomUUID();
    headers['content-type'] = 'application/json';
  }
  return new Request(`http://localhost/api/v2/engines/mrp/${options.path ?? 'run'}`, {
    method, headers, body: method === 'POST' ? JSON.stringify(body) : undefined,
  });
}
