import crypto from 'node:crypto';
import { makeReq } from './pgr3_0_fixture';
import { POST as fromShortageRoute } from '../../../src/app/api/v2/purchasing/requisitions/from-shortage/route';
import { POST as submitRequisitionRoute } from '../../../src/app/api/v2/purchasing/requisitions/[id]/submit/route';
import { POST as createRfqRoute } from '../../../src/app/api/v2/purchasing/rfqs/route';
import { POST as createQuoteRoute } from '../../../src/app/api/v2/purchasing/rfqs/[id]/quotes/route';
import { POST as awardRfqRoute } from '../../../src/app/api/v2/purchasing/rfqs/[id]/award/route';
import { POST as submitOrderRoute } from '../../../src/app/api/v2/purchasing/orders/[id]/submit/route';
import { POST as cancelOrderRoute } from '../../../src/app/api/v2/purchasing/orders/[id]/cancel/route';
import { POST as matchRoute } from '../../../src/app/api/v2/purchasing/matches/route';

export interface ApiCallOpts {
  token: string;
  companyId: string;
  branchId?: string | null;
  idemKey?: string;
  body?: any;
}

export async function callFromShortage(opts: ApiCallOpts) {
  const req = makeReq({
    method: 'POST',
    url: '/api/v2/purchasing/requisitions/from-shortage',
    token: opts.token,
    companyId: opts.companyId,
    branchId: opts.branchId,
    idemKey: opts.idemKey || crypto.randomUUID(),
    body: opts.body,
  });
  const res = await fromShortageRoute(req);
  return { status: res.status, json: await res.json().catch(() => ({})) };
}

export async function callSubmitRequisition(id: string, opts: ApiCallOpts) {
  const req = makeReq({
    method: 'POST',
    url: `/api/v2/purchasing/requisitions/${id}/submit`,
    token: opts.token,
    companyId: opts.companyId,
    branchId: opts.branchId,
    idemKey: opts.idemKey || crypto.randomUUID(),
    body: opts.body,
  });
  const res = await submitRequisitionRoute(req, { params: Promise.resolve({ id }) });
  return { status: res.status, json: await res.json().catch(() => ({})) };
}

export async function callCreateRfq(opts: ApiCallOpts) {
  const req = makeReq({
    method: 'POST',
    url: '/api/v2/purchasing/rfqs',
    token: opts.token,
    companyId: opts.companyId,
    branchId: opts.branchId,
    idemKey: opts.idemKey || crypto.randomUUID(),
    body: opts.body,
  });
  const res = await createRfqRoute(req);
  return { status: res.status, json: await res.json().catch(() => ({})) };
}

export async function callCreateQuote(rfqId: string, opts: ApiCallOpts) {
  const req = makeReq({
    method: 'POST',
    url: `/api/v2/purchasing/rfqs/${rfqId}/quotes`,
    token: opts.token,
    companyId: opts.companyId,
    branchId: opts.branchId,
    idemKey: opts.idemKey || crypto.randomUUID(),
    body: opts.body,
  });
  const res = await createQuoteRoute(req, { params: Promise.resolve({ id: rfqId }) });
  return { status: res.status, json: await res.json().catch(() => ({})) };
}

export async function callAwardRfq(rfqId: string, opts: ApiCallOpts) {
  const req = makeReq({
    method: 'POST',
    url: `/api/v2/purchasing/rfqs/${rfqId}/award`,
    token: opts.token,
    companyId: opts.companyId,
    branchId: opts.branchId,
    idemKey: opts.idemKey || crypto.randomUUID(),
    body: opts.body,
  });
  const res = await awardRfqRoute(req, { params: Promise.resolve({ id: rfqId }) });
  return { status: res.status, json: await res.json().catch(() => ({})) };
}

export async function callSubmitOrder(orderId: string, opts: ApiCallOpts) {
  const req = makeReq({
    method: 'POST',
    url: `/api/v2/purchasing/orders/${orderId}/submit`,
    token: opts.token,
    companyId: opts.companyId,
    branchId: opts.branchId,
    idemKey: opts.idemKey || crypto.randomUUID(),
    body: opts.body,
  });
  const res = await submitOrderRoute(req, { params: Promise.resolve({ id: orderId }) });
  return { status: res.status, json: await res.json().catch(() => ({})) };
}

export async function callCancelOrder(orderId: string, opts: ApiCallOpts) {
  const req = makeReq({
    method: 'POST',
    url: `/api/v2/purchasing/orders/${orderId}/cancel`,
    token: opts.token,
    companyId: opts.companyId,
    branchId: opts.branchId,
    idemKey: opts.idemKey || crypto.randomUUID(),
    body: opts.body,
  });
  const res = await cancelOrderRoute(req, { params: Promise.resolve({ id: orderId }) });
  return { status: res.status, json: await res.json().catch(() => ({})) };
}

export async function callMatch(opts: ApiCallOpts) {
  const req = makeReq({
    method: 'POST',
    url: '/api/v2/purchasing/matches',
    token: opts.token,
    companyId: opts.companyId,
    branchId: opts.branchId,
    idemKey: opts.idemKey || crypto.randomUUID(),
    body: opts.body,
  });
  const res = await matchRoute(req);
  return { status: res.status, json: await res.json().catch(() => ({})) };
}
