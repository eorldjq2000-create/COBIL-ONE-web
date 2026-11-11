import { safeFetch } from '../../outbound';
import { HttpError } from '../../http/errors';

const PORTONE_BASE_URL = 'https://api.portone.io';

export type PortOnePayment = {
  id: string;
  status: string;
  storeId: string | null;
  amountTotal: number | null;
  currency: string | null;
  paidAt: string | null;
};

function getAuthHeader(): string {
  const secret = process.env.PORTONE_API_SECRET;
  if (!secret) throw new HttpError(503, 'PORTONE_NOT_CONFIGURED', '결제 설정이 없습니다');
  return `PortOne ${secret}`;
}

export async function getPortOnePayment(paymentId: string): Promise<PortOnePayment> {
  const authHeader = getAuthHeader();
  const url = `${PORTONE_BASE_URL}/payments/${encodeURIComponent(paymentId)}`;
  let res: Response;
  try {
    res = await safeFetch(url, { method: 'GET', headers: { Authorization: authHeader }, timeoutMs: 10000 });
  } catch {
    throw new HttpError(502, 'PORTONE_LOOKUP_FAILED', '포트원 결제 조회에 실패했습니다');
  }
  if (res.status === 404) throw new HttpError(404, 'PORTONE_PAYMENT_NOT_FOUND', '포트원에 결제 건이 없습니다');
  if (!res.ok) throw new HttpError(502, 'PORTONE_LOOKUP_FAILED', '포트원 결제 조회에 실패했습니다');

  let body: any;
  try {
    body = await res.json();
  } catch {
    throw new HttpError(502, 'PORTONE_LOOKUP_FAILED', '포트원 결제 조회 응답을 파싱할 수 없습니다');
  }

  return {
    id: body.id ?? paymentId,
    status: body.status,
    storeId: body.storeId ?? null,
    amountTotal: body.amount?.total ?? null,
    currency: body.currency ?? null,
    paidAt: body.paidAt ?? null,
  };
}

export async function cancelPortOnePayment(paymentId: string, reason: string): Promise<void> {
  const authHeader = getAuthHeader();
  const url = `${PORTONE_BASE_URL}/payments/${encodeURIComponent(paymentId)}/cancel`;
  let res: Response;
  try {
    res = await safeFetch(url, {
      method: 'POST',
      headers: { Authorization: authHeader, 'content-type': 'application/json' },
      body: JSON.stringify({ reason }),
      timeoutMs: 10000,
    });
  } catch {
    throw new HttpError(502, 'PORTONE_CANCEL_FAILED', '포트원 결제 취소에 실패했습니다');
  }
  if (!res.ok) throw new HttpError(502, 'PORTONE_CANCEL_FAILED', '포트원 결제 취소에 실패했습니다');
}

export type PortOneCancelResult =
  | { kind: 'SUCCEEDED'; cancellationId: string | null }
  | { kind: 'REJECTED'; code: string }
  | { kind: 'UNKNOWN'; code: string };

export async function cancelPortOnePaymentResult(
  paymentId: string,
  reason: string
): Promise<PortOneCancelResult> {
  const authHeader = getAuthHeader();
  const url = `${PORTONE_BASE_URL}/payments/${encodeURIComponent(paymentId)}/cancel`;
  let res: Response;
  try {
    res = await safeFetch(url, {
      method: 'POST',
      headers: { Authorization: authHeader, 'content-type': 'application/json' },
      body: JSON.stringify({ reason }),
      timeoutMs: 10000,
    });
  } catch {
    return { kind: 'UNKNOWN', code: 'TIMEOUT_OR_NETWORK' };
  }

  if (res.status >= 500) {
    return { kind: 'UNKNOWN', code: 'PG_5XX' };
  }

  if (res.status === 409) {
    let body: any;
    try {
      body = await res.json();
    } catch {
      return { kind: 'UNKNOWN', code: 'CONFLICT' };
    }
    const code = typeof body?.type === 'string' && body.type ? body.type : 'CONFLICT';
    return { kind: 'UNKNOWN', code };
  }

  if (res.status >= 400 && res.status < 500) {
    let body: any;
    try {
      body = await res.json();
    } catch {
      return { kind: 'REJECTED', code: `HTTP_${res.status}` };
    }
    const code = typeof body?.type === 'string' && body.type ? body.type : `HTTP_${res.status}`;
    return { kind: 'REJECTED', code };
  }

  let body: any;
  try {
    body = await res.json();
  } catch {
    return { kind: 'UNKNOWN', code: 'BAD_BODY' };
  }

  const cancellationStatus = body?.cancellation?.status;
  if (cancellationStatus === 'SUCCEEDED') {
    return { kind: 'SUCCEEDED', cancellationId: body.cancellation.id ?? null };
  }
  if (cancellationStatus === 'FAILED') {
    return { kind: 'REJECTED', code: 'CANCELLATION_FAILED' };
  }
  return { kind: 'UNKNOWN', code: `CANCELLATION_${cancellationStatus ?? 'UNKNOWN'}` };
}

export function assertPortOneConfigured(): void { getAuthHeader(); }

export type PortOneBillingKey = { status: string; storeId: string | null; customerId: string | null };
export async function getPortOneBillingKey(billingKey: string): Promise<PortOneBillingKey> {
  const authHeader = getAuthHeader();
  const storeId = process.env.NEXT_PUBLIC_PORTONE_STORE_ID ?? '';
  const url = `${PORTONE_BASE_URL}/billing-keys/${encodeURIComponent(billingKey)}?storeId=${encodeURIComponent(storeId)}`;
  let res: Response;
  try {
    res = await safeFetch(url, { method: 'GET', headers: { Authorization: authHeader }, timeoutMs: 10000 });
  } catch {
    throw new HttpError(502, 'PORTONE_LOOKUP_FAILED', '포트원 빌링키 조회에 실패했습니다');
  }
  if (!res.ok) throw new HttpError(502, 'PORTONE_LOOKUP_FAILED', '포트원 빌링키 조회에 실패했습니다');
  let body: any;
  try { body = await res.json(); } catch {
    throw new HttpError(502, 'PORTONE_LOOKUP_FAILED', '포트원 빌링키 응답을 파싱할 수 없습니다');
  }
  return { status: body?.status, storeId: body?.storeId ?? null, customerId: body?.customer?.id ?? null };
}

export type BillingPayResult =
  | { kind: 'ACCEPTED' } | { kind: 'ALREADY_PAID' }
  | { kind: 'REJECTED'; code: string } | { kind: 'UNKNOWN'; code: string };

export async function payWithPortOneBillingKey(
  paymentId: string,
  input: { billingKey: string; orderName: string; amountTotal: number; customerId: string }
): Promise<BillingPayResult> {
  const authHeader = getAuthHeader();
  const url = `${PORTONE_BASE_URL}/payments/${encodeURIComponent(paymentId)}/billing-key`;
  let res: Response;
  try {
    res = await safeFetch(url, {
      method: 'POST',
      headers: { Authorization: authHeader, 'content-type': 'application/json' },
      body: JSON.stringify({ billingKey: input.billingKey, orderName: input.orderName, amount: { total: input.amountTotal }, currency: 'KRW', customer: { id: input.customerId } }),
      timeoutMs: 10000,
    });
  } catch { return { kind: 'UNKNOWN', code: 'TIMEOUT_OR_NETWORK' }; }
  if (res.status >= 500) return { kind: 'UNKNOWN', code: 'PG_5XX' };
  if (res.status === 409) {
    let body: any;
    try { body = await res.json(); } catch { return { kind: 'UNKNOWN', code: 'CONFLICT' }; }
    if (body?.type === 'ALREADY_PAID') return { kind: 'ALREADY_PAID' };
    return { kind: 'UNKNOWN', code: typeof body?.type === 'string' && body.type ? body.type : 'CONFLICT' };
  }
  if (res.status >= 400 && res.status < 500) {
    let body: any;
    try { body = await res.json(); } catch { return { kind: 'REJECTED', code: `HTTP_${res.status}` }; }
    return { kind: 'REJECTED', code: typeof body?.type === 'string' && body.type ? body.type : `HTTP_${res.status}` };
  }
  if (!res.ok) return { kind: 'UNKNOWN', code: `HTTP_${res.status}` };
  return { kind: 'ACCEPTED' };
}

export async function deletePortOneBillingKey(billingKey: string): Promise<void> {
  const authHeader = getAuthHeader();
  const storeId = process.env.NEXT_PUBLIC_PORTONE_STORE_ID ?? '';
  const url = `${PORTONE_BASE_URL}/billing-keys/${encodeURIComponent(billingKey)}?storeId=${encodeURIComponent(storeId)}`;
  let res: Response;
  try {
    res = await safeFetch(url, { method: 'DELETE', headers: { Authorization: authHeader }, timeoutMs: 10000 });
  } catch { throw new HttpError(502, 'PORTONE_BILLING_KEY_DELETE_FAILED', '포트원 빌링키 삭제에 실패했습니다'); }
  if (!res.ok) throw new HttpError(502, 'PORTONE_BILLING_KEY_DELETE_FAILED', '포트원 빌링키 삭제에 실패했습니다');
}
