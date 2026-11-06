import { GET as list, POST as create } from '../../../src/app/api/v2/r/[resource]/route';
import { GET as detail, PATCH as update } from '../../../src/app/api/v2/r/[resource]/[id]/route';
import { POST as transition } from '../../../src/app/api/v2/r/[resource]/[id]/transition/route';
import { POST as cancel } from '../../../src/app/api/v2/r/[resource]/[id]/cancel/route';
import { makeReq, type TestEnv } from './pgr3_0_fixture';

export interface ResourceRequest {
  resource: string;
  token: string;
  method?: 'GET' | 'POST' | 'PATCH';
  id?: string;
  action?: 'transition' | 'cancel';
  companyId?: string;
  body?: Record<string, unknown>;
  search?: Record<string, string | number | boolean>;
  idemKey?: string;
}

export async function requestResource(env: TestEnv, options: ResourceRequest) {
  const { resource, id, action } = options;
  if (action && !id) throw new Error('상태 전이와 취소에는 행 id가 필요합니다');
  const method = options.method ?? (action ? 'POST' : 'GET');
  const url = `/api/v2/r/${resource}${id ? `/${id}` : ''}${action ? `/${action}` : ''}`;
  const req = makeReq({
    ...options,
    url,
    method,
    companyId: options.companyId ?? env.seed.companyAId,
  });
  if (!id) {
    const context = { params: Promise.resolve({ resource }) };
    return method === 'POST' ? create(req, context) : list(req, context);
  }
  const context = { params: Promise.resolve({ resource, id }) };
  if (action === 'transition') return transition(req, context);
  if (action === 'cancel') return cancel(req, context);
  return method === 'PATCH' ? update(req, context) : detail(req, context);
}
