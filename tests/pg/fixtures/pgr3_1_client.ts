import { makeReq } from './pgr3_0_fixture';
import type { M2Env } from './pgr3_1_seed';
import {
  GET as getList,
  POST as createResource,
} from '../../../src/app/api/v2/r/[resource]/route';
import {
  GET as getDetail,
  PATCH as updateResource,
} from '../../../src/app/api/v2/r/[resource]/[id]/route';
import { POST as cancelResource } from '../../../src/app/api/v2/r/[resource]/[id]/cancel/route';
import { POST as transitionResource } from '../../../src/app/api/v2/r/[resource]/[id]/transition/route';

export interface ApiResult {
  status: number;
  body: any;
}

type Handler = (req: Request, ctx: { params: Promise<any> }) => Promise<Response>;

// 범용 v2/r 라우트 핸들러를 직접 호출하는 시험용 클라이언트
export function m2Client(env: M2Env, token: string = env.tokenA) {
  const call = async (
    fn: Handler,
    opts: { method: string; url: string; body?: any; search?: Record<string, string | number | boolean> },
    params: Record<string, string>
  ): Promise<ApiResult> => {
    const req = makeReq({ ...opts, token, companyId: env.seed.companyAId });
    const res = await fn(req, { params: Promise.resolve(params) });
    return { status: res.status, body: await res.json().catch(() => null) };
  };
  const base = (r: string) => `/api/v2/r/${r}`;
  return {
    list: (r: string, search?: Record<string, string | number | boolean>) =>
      call(getList, { method: 'GET', url: base(r), search }, { resource: r }),
    create: (r: string, body: any) =>
      call(createResource, { method: 'POST', url: base(r), body }, { resource: r }),
    get: (r: string, id: string) =>
      call(getDetail, { method: 'GET', url: `${base(r)}/${id}` }, { resource: r, id }),
    patch: (r: string, id: string, body: any) =>
      call(updateResource, { method: 'PATCH', url: `${base(r)}/${id}`, body }, { resource: r, id }),
    transition: (r: string, id: string, from: string, to: string) =>
      call(transitionResource, { method: 'POST', url: `${base(r)}/${id}/transition`, body: { from, to } }, { resource: r, id }),
    cancel: (r: string, id: string, reason: string) =>
      call(cancelResource, { method: 'POST', url: `${base(r)}/${id}/cancel`, body: { reason } }, { resource: r, id }),
  };
}
