import { makeReq, createTestToken } from './pgr3_0_fixture';
import { POST as postReceiptRoute } from '@/app/api/v2/stock-receipts/route';
import { POST as postMovementRoute } from '@/app/api/v2/inventory/movements/route';
import { POST as saveCountLinesRoute } from '@/app/api/v2/inventory/counts/[id]/lines/route';
import { POST as submitCountRoute } from '@/app/api/v2/inventory/counts/[id]/submit/route';
import { POST as postCountAdjustmentRoute } from '@/app/api/v2/inventory/counts/[id]/post/route';
import { POST as masterActionRoute } from '@/app/api/v2/inventory/master-actions/route';
import { GET as getSummaryRoute } from '@/app/api/v2/inventory/summary/route';

export { makeReq, createTestToken };

export interface CallOpts {
  token: string;
  companyId: string;
  body?: any;
  idemKey?: string;
  search?: Record<string, string | number | boolean>;
}

export async function callStockReceipt(opts: CallOpts) {
  const req = makeReq({ method: 'POST', url: '/api/v2/stock-receipts', ...opts });
  return await postReceiptRoute(req);
}

export async function callStockMovement(opts: CallOpts) {
  const req = makeReq({ method: 'POST', url: '/api/v2/inventory/movements', ...opts });
  return await postMovementRoute(req);
}

export async function callSaveCountLines(countId: string, opts: CallOpts) {
  const req = makeReq({ method: 'POST', url: `/api/v2/inventory/counts/${countId}/lines`, ...opts });
  return await saveCountLinesRoute(req, { params: Promise.resolve({ id: countId }) });
}

export async function callSubmitCount(countId: string, opts: CallOpts) {
  const req = makeReq({ method: 'POST', url: `/api/v2/inventory/counts/${countId}/submit`, ...opts });
  return await submitCountRoute(req, { params: Promise.resolve({ id: countId }) });
}

export async function callPostCountAdjustment(countId: string, opts: CallOpts) {
  const req = makeReq({ method: 'POST', url: `/api/v2/inventory/counts/${countId}/post`, ...opts });
  return await postCountAdjustmentRoute(req, { params: Promise.resolve({ id: countId }) });
}

export async function callMasterAction(opts: CallOpts) {
  const req = makeReq({ method: 'POST', url: '/api/v2/inventory/master-actions', ...opts });
  return await masterActionRoute(req);
}

export async function callGetSummary(opts: CallOpts) {
  const req = makeReq({ method: 'GET', url: '/api/v2/inventory/summary', ...opts });
  return await getSummaryRoute(req);
}
