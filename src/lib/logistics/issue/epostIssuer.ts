import { classifyHttp, type IssueResult } from './classifyHttp';
import {
  buildEpostCancelXml,
  buildEpostIssueXml,
  parseEpostCancelResponse,
  parseEpostContractResponse,
  parseEpostIssueResponse,
} from './epostIssuer.map';
import type {
  IssueRequest,
  ProviderCredentialContext,
  WaybillIssuer,
} from './issuer';

const EPOST_API_URL = 'https://openapi.epost.go.kr/postal/parcel';

export const epostIssuer: WaybillIssuer = {
  id: 'epost',
  finalityMinutes: 120,

  async checkContract(
    ctx: ProviderCredentialContext,
    fetchFn?: typeof fetch
  ): Promise<{ approval: 'APPROVED' | 'PENDING' | 'REJECTED'; message?: string }> {
    const fn = fetchFn || fetch;
    try {
      const res = await fn(`${EPOST_API_URL}/checkContract`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/xml', 'X-Service-Key': ctx.serviceKey },
        body: `<contractCode>${ctx.contract.contract_code}</contractCode>`,
      });
      const text = await res.text();
      return parseEpostContractResponse(text, res.status);
    } catch {
      return { approval: 'REJECTED', message: '우체국 서버에 연결할 수 없습니다.' };
    }
  },

  async issue(req: IssueRequest, fetchFn?: typeof fetch): Promise<IssueResult> {
    const fn = fetchFn || fetch;
    const xml = buildEpostIssueXml(req);

    try {
      const res = await fn(`${EPOST_API_URL}/apply`, {
        method: 'POST',
        headers: {
          'Content-Type': 'application/xml',
          'X-Service-Key': req.ctx.serviceKey,
        },
        body: xml,
      });
      const text = await res.text();
      return parseEpostIssueResponse(text, res.status);
    } catch (err: unknown) {
      const isAbort = err instanceof Error && err.name === 'AbortError';
      if (isAbort) {
        return classifyHttp({
          phase: 'sent',
          vendorErrorCode: 'TIMEOUT',
          vendorErrorMessage: '우체국 요청 시간 초과',
        });
      }
      return classifyHttp({
        phase: 'not_sent',
        vendorErrorMessage: '우체국 서버에 연결할 수 없습니다.',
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
      const res = await fn(`${EPOST_API_URL}/lookup?reqNo=${encodeURIComponent(vendorOrderNo)}`, {
        method: 'GET',
        headers: { 'X-Service-Key': ctx.serviceKey },
      });
      if (res.status === 404) {
        return { ok: false, code: 'NOT_FOUND' };
      }
      const text = await res.text();
      return parseEpostIssueResponse(text, res.status);
    } catch {
      return classifyHttp({
        phase: 'not_sent',
        vendorErrorMessage: '우체국 조회 연결 실패',
      });
    }
  },

  async cancel(
    issueRef: string,
    ctx: ProviderCredentialContext,
    fetchFn?: typeof fetch
  ): Promise<{ ok: true } | { ok: false; code: 'ALREADY_PICKED_UP' | string; message: string }> {
    const fn = fetchFn || fetch;
    const xml = buildEpostCancelXml(issueRef, ctx);
    try {
      const res = await fn(`${EPOST_API_URL}/cancel`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/xml', 'X-Service-Key': ctx.serviceKey },
        body: xml,
      });
      const text = await res.text();
      return parseEpostCancelResponse(text, res.status);
    } catch {
      return { ok: false, code: 'NETWORK_ERROR', message: '취소 요청 중 네트워크 오류가 발생했습니다.' };
    }
  },
};
