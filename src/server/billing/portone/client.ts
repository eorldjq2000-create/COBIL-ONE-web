import { safeFetch } from '@/server/outbound';
import { HttpError } from '@/server/http/errors';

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
