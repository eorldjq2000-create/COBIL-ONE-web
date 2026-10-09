import { classifyHttp, type IssueResult } from './classifyHttp';
import {
  buildGoodsflowCancelPayload,
  buildGoodsflowIssuePayload,
  parseGoodsflowCancelResponse,
  parseGoodsflowContractResponse,
  parseGoodsflowIssueResponse,
} from './goodsflowIssuer.map';
import type {
  IssueRequest,
  ProviderCredentialContext,
  WaybillIssuer,
} from './issuer';

const GOODSFLOW_API_URL = 'https://api.goodsflow.com/v1/parcel';

export const goodsflowIssuer: WaybillIssuer = {
  id: 'goodsflow',
  finalityMinutes: 120,

  async checkContract(
    ctx: ProviderCredentialContext,
    fetchFn?: typeof fetch
  ): Promise<{ approval: 'APPROVED' | 'PENDING' | 'REJECTED'; message?: string }> {
    const fn = fetchFn || fetch;
    try {
      const res = await fn(`${GOODSFLOW_API_URL}/contracts/check`, {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          Authorization: `Bearer ${ctx.serviceKey}`,
        },
        body: JSON.stringify({ contractCode: ctx.contract.contract_code }),
      });
      const text = await res.text();
      return parseGoodsflowContractResponse(text, res.status);
    } catch {
      return { approval: 'REJECTED', message: '굿스플로 서버에 연결할 수 없습니다.' };
    }
  },

  async issue(req: IssueRequest, fetchFn?: typeof fetch): Promise<IssueResult> {
    const fn = fetchFn || fetch;
    const body = buildGoodsflowIssuePayload(req);

    try {
      const res = await fn(`${GOODSFLOW_API_URL}/orders`, {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          Authorization: `Bearer ${req.ctx.serviceKey}`,
        },
        body,
      });
      const text = await res.text();
      return parseGoodsflowIssueResponse(text, res.status);
    } catch (err: unknown) {
      const isAbort = err instanceof Error && err.name === 'AbortError';
      if (isAbort) {
        return classifyHttp({
          phase: 'sent',
          vendorErrorCode: 'TIMEOUT',
          vendorErrorMessage: '굿스플로 요청 시간 초과',
        });
      }
      return classifyHttp({
        phase: 'not_sent',
        vendorErrorMessage: '굿스플로 서버에 연결할 수 없습니다.',
      });
    }
  },

  async lookup(
    vendorOrderNo: string,
    ctx: ProviderCredentialContext,
    fetchFn?: typeof fetch
  ): Promise<IssueResult | { ok: false; code: 'NOT_FOUND' | 'CANCELED' }> {
    const fn = fetchFn || fetch;
    try {
      const res = await fn(`${GOODSFLOW_API_URL}/orders/${encodeURIComponent(vendorOrderNo)}`, {
        method: 'GET',
        headers: { Authorization: `Bearer ${ctx.serviceKey}` },
      });
      if (res.status === 404) {
        return { ok: false, code: 'NOT_FOUND' };
      }
      const text = await res.text();
      return parseGoodsflowIssueResponse(text, res.status);
    } catch {
      return classifyHttp({
        phase: 'not_sent',
        vendorErrorMessage: '굿스플로 조회 연결 실패',
      });
    }
  },

  async cancel(
    issueRef: string,
    ctx: ProviderCredentialContext,
    fetchFn?: typeof fetch
  ): Promise<{ ok: true } | { ok: false; code: 'ALREADY_PICKED_UP' | string; message: string }> {
    const fn = fetchFn || fetch;
    const body = buildGoodsflowCancelPayload(issueRef, ctx);
    try {
      const res = await fn(`${GOODSFLOW_API_URL}/orders/cancel`, {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          Authorization: `Bearer ${ctx.serviceKey}`,
        },
        body,
      });
      const text = await res.text();
      return parseGoodsflowCancelResponse(text, res.status);
    } catch {
      return { ok: false, code: 'NETWORK_ERROR', message: '취소 요청 중 네트워크 오류가 발생했습니다.' };
    }
  },
};
