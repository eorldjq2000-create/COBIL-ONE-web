import { fetchWithTimeout } from '../fetchWithTimeout';

interface PayWithBillingKeyParams {
  billingKey: string;
  orderName: string;
  customerId: string;
  amount: number;
}

export type PortoneNormalizedResult<T = void> = 
  | { ok: true; data: T }
  | { ok: false; error: 'ALREADY_PAID' | 'DECLINED' | 'KEY_INVALID' | 'UNKNOWN' | 'NOT_FOUND' };

function getSecret() {
  const secret = process.env.PORTONE_API_SECRET;
  if (!secret) throw new Error('PORTONE_API_SECRET not set');
  return secret;
}

export async function payWithBillingKey(
  paymentId: string,
  params: PayWithBillingKeyParams
): Promise<PortoneNormalizedResult> {
  try {
    const res = await fetchWithTimeout(
      `https://api.portone.io/payments/${paymentId}/billing-key`,
      {
        method: 'POST',
        headers: {
          Authorization: `PortOne ${getSecret()}`,
          'Content-Type': 'application/json',
        },
        body: JSON.stringify({
          billingKey: params.billingKey,
          orderName: params.orderName,
          customer: { id: params.customerId },
          amount: { total: params.amount },
          currency: 'KRW',
        }),
      },
      10000
    );

    if (res.ok) {
      return { ok: true, data: undefined };
    }

    const body = await res.text();
    console.error(`payWithBillingKey failed for ${paymentId}: ${res.status} ${body}`);
    let data;
    try { data = JSON.parse(body); } catch { /* ignore */ }

    const type = data?.type || '';
    if (type === 'AlreadyPaidError') return { ok: false, error: 'ALREADY_PAID' };
    if (type === 'BillingKeyNotFoundError' || type === 'BillingKeyAlreadyDeletedError') return { ok: false, error: 'KEY_INVALID' };
    if (type === 'PgProviderError') return { ok: false, error: 'DECLINED' };

    return { ok: false, error: 'UNKNOWN' };
  } catch (err) {
    console.error(`payWithBillingKey network error for ${paymentId}:`, err);
    return { ok: false, error: 'UNKNOWN' };
  }
}

export async function getPayment(paymentId: string): Promise<PortoneNormalizedResult<any>> {
  try {
    const res = await fetchWithTimeout(
      `https://api.portone.io/payments/${paymentId}`,
      {
        method: 'GET',
        headers: { Authorization: `PortOne ${getSecret()}` },
      },
      10000
    );

    if (res.ok) {
      const data = await res.json();
      return { ok: true, data };
    }

    if (res.status === 404) {
      return { ok: false, error: 'NOT_FOUND' };
    }

    const body = await res.text();
    console.error(`getPayment failed for ${paymentId}: ${res.status} ${body}`);
    return { ok: false, error: 'UNKNOWN' };
  } catch (err) {
    console.error(`getPayment network error for ${paymentId}:`, err);
    return { ok: false, error: 'UNKNOWN' };
  }
}

export async function deleteBillingKey(billingKey: string): Promise<PortoneNormalizedResult> {
  try {
    const res = await fetchWithTimeout(
      `https://api.portone.io/billing-keys/${billingKey}`,
      {
        method: 'DELETE',
        headers: { Authorization: `PortOne ${getSecret()}` },
      },
      10000
    );

    if (res.ok) {
      return { ok: true, data: undefined };
    }

    const body = await res.text();
    console.error(`deleteBillingKey failed: ${res.status} ${body}`);
    return { ok: false, error: 'UNKNOWN' };
  } catch (err) {
    console.error(`deleteBillingKey network error:`, err);
    return { ok: false, error: 'UNKNOWN' };
  }
}
