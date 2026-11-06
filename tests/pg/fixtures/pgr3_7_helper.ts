import { registerResources } from '../../../src/server/resources/registry';
import { hrapprovalResources } from '../../../src/server/resources/domains/hr_approval';
import { makeReq } from './pgr3_0_fixture';
import { GET as listRoute, POST as createRoute } from '../../../src/app/api/v2/r/[resource]/route';
import { GET as getRoute, PATCH as patchRoute } from '../../../src/app/api/v2/r/[resource]/[id]/route';
import { POST as transitionRoute } from '../../../src/app/api/v2/r/[resource]/[id]/transition/route';
import { POST as cancelRoute } from '../../../src/app/api/v2/r/[resource]/[id]/cancel/route';

// 등록은 시험 파일당 한 번(beforeAll). 이름이 중복이면 registerResources 가 던져 시험이 실패한다.
export function registerHrApproval(): void {
  registerResources(hrapprovalResources);
}

export interface ApiOpts {
  token: string;
  companyId: string;
  id?: string;
  body?: unknown;
  search?: Record<string, string | number | boolean>;
}
export interface ApiRes {
  status: number;
  body: any;
}

async function done(res: Response): Promise<ApiRes> {
  const text = await res.text();
  return { status: res.status, body: text ? JSON.parse(text) : null };
}

const base = (r: string) => `/api/v2/r/${r}`;

export const api = {
  list: (r: string, o: ApiOpts) =>
    listRoute(
      makeReq({ method: 'GET', url: base(r), token: o.token, companyId: o.companyId, search: o.search }),
      { params: Promise.resolve({ resource: r }) }
    ).then(done),
  create: (r: string, o: ApiOpts) =>
    createRoute(
      makeReq({ method: 'POST', url: base(r), token: o.token, companyId: o.companyId, body: o.body }),
      { params: Promise.resolve({ resource: r }) }
    ).then(done),
  get: (r: string, o: ApiOpts) =>
    getRoute(
      makeReq({ method: 'GET', url: `${base(r)}/${o.id}`, token: o.token, companyId: o.companyId }),
      { params: Promise.resolve({ resource: r, id: o.id! }) }
    ).then(done),
  patch: (r: string, o: ApiOpts) =>
    patchRoute(
      makeReq({ method: 'PATCH', url: `${base(r)}/${o.id}`, token: o.token, companyId: o.companyId, body: o.body }),
      { params: Promise.resolve({ resource: r, id: o.id! }) }
    ).then(done),
  transition: (r: string, o: ApiOpts) =>
    transitionRoute(
      makeReq({ method: 'POST', url: `${base(r)}/${o.id}/transition`, token: o.token, companyId: o.companyId, body: o.body }),
      { params: Promise.resolve({ resource: r, id: o.id! }) }
    ).then(done),
  cancel: (r: string, o: ApiOpts) =>
    cancelRoute(
      makeReq({ method: 'POST', url: `${base(r)}/${o.id}/cancel`, token: o.token, companyId: o.companyId, body: o.body }),
      { params: Promise.resolve({ resource: r, id: o.id! }) }
    ).then(done),
};

// 서버가 정하는 열을 본문에 넣으면 400 이어야 한다.
export const SERVER_KEYS = ['company_id', 'branch_id', 'created_by', 'status', 'document_no'];
