import { classifyHttp, type IssueResult } from './classifyHttp';
import type { IssueRequest, ProviderCredentialContext } from './issuer';

export function buildGoodsflowIssuePayload(req: IssueRequest): string {
  return JSON.stringify({
    vendorOrderNo: req.vendorOrderNo,
    contractCode: req.ctx.contract.contract_code,
    sender: req.ctx.contract.sender,
    recipient: req.recipient,
    parcel: req.parcel,
  });
}

export function buildGoodsflowCancelPayload(issueRef: string, ctx: ProviderCredentialContext): string {
  return JSON.stringify({
    contractCode: ctx.contract.contract_code,
    issueRef,
  });
}

export function parseGoodsflowIssueResponse(bodyText: string, status: number): IssueResult {
  if (!bodyText || bodyText.trim().length === 0) {
    return classifyHttp({ phase: 'sent', status, bodyText: '' });
  }

  let json: Record<string, unknown> | null = null;
  try {
    json = JSON.parse(bodyText);
  } catch {
    return classifyHttp({
      phase: 'sent',
      status,
      bodyText,
      vendorErrorCode: 'MALFORMED_JSON',
      vendorErrorMessage: '굿스플로 응답 JSON 파싱 실패',
    });
  }

  const data = (json && typeof json.data === 'object' && json.data !== null)
    ? (json.data as Record<string, unknown>)
    : json;

  const trackingNo = (data?.invoiceNo || data?.trackingNumber || json?.trackingNumber || json?.invoiceNo) as string | undefined;
  const issueRef = (data?.transNo || json?.transNo || trackingNo) as string | undefined;
  const vendorCode = (json?.code || json?.errorCode) as string | undefined;
  const vendorMsg = (json?.message || json?.errMsg) as string | undefined;

  return classifyHttp({
    phase: 'sent',
    status,
    bodyText,
    parsedTrackingNo: trackingNo,
    issueRef,
    vendorErrorCode: vendorCode,
    vendorErrorMessage: vendorMsg,
    raw: json,
  });
}

export function parseGoodsflowCancelResponse(
  bodyText: string,
  status: number
): { ok: true } | { ok: false; code: 'ALREADY_PICKED_UP' | string; message: string } {
  if (status !== 200) {
    return { ok: false, code: `HTTP_${status}`, message: `취소 요청 실패(${status})` };
  }

  try {
    const json = JSON.parse(bodyText) as Record<string, unknown>;
    const code = (json.code || '') as string;
    const msg = (json.message || '취소 실패') as string;

    if (json.success === true || code === 'SUCCESS') {
      return { ok: true };
    }
    if (code === 'ALREADY_PICKED_UP' || /집하/.test(msg)) {
      return { ok: false, code: 'ALREADY_PICKED_UP', message: msg };
    }
    return { ok: false, code: code || 'CANCEL_FAILED', message: msg };
  } catch {
    return { ok: false, code: 'MALFORMED_JSON', message: '응답 파싱 오류' };
  }
}

export function parseGoodsflowContractResponse(
  bodyText: string,
  status: number
): { approval: 'APPROVED' | 'PENDING' | 'REJECTED'; message?: string } {
  if (status === 401) {
    return { approval: 'REJECTED', message: '인증 실패(서비스키 오류)' };
  }
  try {
    const json = JSON.parse(bodyText) as Record<string, unknown>;
    if (status === 200 && (json.success === true || json.code === 'SUCCESS')) {
      return { approval: 'APPROVED', message: '계약 승인 확인됨' };
    }
    return { approval: 'REJECTED', message: (json.message as string) || '계약 확인 불가' };
  } catch {
    return { approval: 'REJECTED', message: '응답 파싱 실패' };
  }
}
