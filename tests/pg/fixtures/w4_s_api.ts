import crypto from 'node:crypto';
import { POST as createOrderRoute } from '../../../src/app/api/v2/sales-orders/route';
import { GET as getOrderRoute, DELETE as deleteOrderRoute } from '../../../src/app/api/v2/sales-orders/[id]/route';
import { POST as confirmOrderRoute } from '../../../src/app/api/v2/sales-orders/[id]/confirm/route';
import { POST as convertQuotationRoute } from '../../../src/app/api/v2/sales/quotations/[id]/convert/route';
import { POST as actContractRoute } from '../../../src/app/api/v2/sales/contracts/[id]/act/route';
import { POST as createReturnRoute } from '../../../src/app/api/v2/sales/returns/route';
import { POST as actReturnRoute } from '../../../src/app/api/v2/sales/returns/[id]/act/route';
import { POST as actCrmRoute } from '../../../src/app/api/v2/sales/crm/[id]/act/route';
import { GET as getSummaryRoute } from '../../../src/app/api/v2/sales/summary/route';
import { POST as postOcrRoute } from '../../../src/app/api/v2/crm/ocr/business-card/route';
import { GET as getOcrRoute } from '../../../src/app/api/v2/crm/ocr/business-card/[id]/route';

export interface ReqOptions {
  token: string;
  companyId: string;
  branchId?: string | null;
  idemKey?: string;
  body?: unknown;
  params?: Record<string, string>;
}

export function makeSalesReq(method: string, path: string, options: ReqOptions): Request {
  const headers: Record<string, string> = {
    authorization: `Bearer ${options.token}`,
    'x-company-id': options.companyId,
    'content-type': 'application/json',
  };
  if (options.branchId) headers['x-branch-id'] = options.branchId;
  if (['POST', 'PUT', 'PATCH', 'DELETE'].includes(method.toUpperCase())) {
    headers['idempotency-key'] = options.idemKey || `idem-${crypto.randomUUID()}`;
  }
  const init: RequestInit = { method, headers };
  if (options.body !== undefined && ['POST', 'PUT', 'PATCH', 'DELETE'].includes(method.toUpperCase())) {
    init.body = JSON.stringify(options.body);
  }
  return new Request(`http://localhost${path}`, init);
}

export async function parseRes(res: Response): Promise<{ status: number; body: any }> {
  let body: any = null;
  try {
    const text = await res.text();
    if (text) body = JSON.parse(text);
  } catch {
    body = null;
  }
  return { status: res.status, body };
}

export async function callCreateSalesOrder(options: ReqOptions) {
  const req = makeSalesReq('POST', '/api/v2/sales-orders', options);
  return parseRes(await createOrderRoute(req));
}

export async function callGetSalesOrder(id: string, options: ReqOptions) {
  const req = makeSalesReq('GET', `/api/v2/sales-orders/${id}`, options);
  return parseRes(await getOrderRoute(req, { params: Promise.resolve({ id }) }));
}

export async function callConfirmSalesOrder(id: string, options: ReqOptions) {
  const req = makeSalesReq('POST', `/api/v2/sales-orders/${id}/confirm`, options);
  return parseRes(await confirmOrderRoute(req, { params: Promise.resolve({ id }) }));
}

export async function callConvertQuotation(id: string, options: ReqOptions) {
  const req = makeSalesReq('POST', `/api/v2/sales/quotations/${id}/convert`, options);
  return parseRes(await convertQuotationRoute(req, { params: Promise.resolve({ id }) }));
}

export async function callActContract(id: string, options: ReqOptions) {
  const req = makeSalesReq('POST', `/api/v2/sales/contracts/${id}/act`, options);
  return parseRes(await actContractRoute(req, { params: Promise.resolve({ id }) }));
}

export async function callCreateReturn(options: ReqOptions) {
  const req = makeSalesReq('POST', '/api/v2/sales/returns', options);
  return parseRes(await createReturnRoute(req));
}

export async function callActReturn(id: string, options: ReqOptions) {
  const req = makeSalesReq('POST', `/api/v2/sales/returns/${id}/act`, options);
  return parseRes(await actReturnRoute(req, { params: Promise.resolve({ id }) }));
}

export async function callActCrm(id: string, options: ReqOptions) {
  const req = makeSalesReq('POST', `/api/v2/sales/crm/${id}/act`, options);
  return parseRes(await actCrmRoute(req, { params: Promise.resolve({ id }) }));
}

export async function callGetSummary(options: ReqOptions) {
  const req = makeSalesReq('GET', '/api/v2/sales/summary', options);
  return parseRes(await getSummaryRoute(req));
}

export async function callPostOcr(options: ReqOptions) {
  const req = makeSalesReq('POST', '/api/v2/crm/ocr/business-card', options);
  return parseRes(await postOcrRoute(req));
}

export async function callGetOcr(id: string, options: ReqOptions) {
  const req = makeSalesReq('GET', `/api/v2/crm/ocr/business-card/${id}`, options);
  return parseRes(await getOcrRoute(req, { params: Promise.resolve({ id }) }));
}
