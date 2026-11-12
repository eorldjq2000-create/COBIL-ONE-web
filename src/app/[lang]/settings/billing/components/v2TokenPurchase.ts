import { toast } from 'sonner';
import { v2Fetch, V2Error } from '@/lib/v2/client';

export type TokenQuoteView = {
  quantity: number;
  unitPriceMilli: number;
  discountRate: number;
  supplyKrw: string;
  vatKrw: string;
  totalKrw: string;
  currency: 'KRW';
  cheaperQuantity: number | null;
};

export function fetchTokenQuote(quantity: number): Promise<TokenQuoteView> {
  return v2Fetch<TokenQuoteView>('/api/v2/billing/tokens/quote?quantity=' + quantity);
}

export type CardPay = (
  paymentId: string,
  orderName: string,
  totalAmount: number
) => Promise<{ code?: string; message?: string } | null | undefined>;

export async function runV2TokenPurchase(a: {
  quantity: number;
  idempotencyKey: string;
  attemptKeyRef: { current: string | null };
  requestCardPayment: CardPay;
  t: (k: string) => string;
}): Promise<void> {
  let prep: { paymentId: string; amountKrw: string; orderName: string };
  try {
    prep = await v2Fetch<{ paymentId: string; amountKrw: string; orderName: string }>(
      '/api/v2/billing/tokens/prepare',
      {
        method: 'POST',
        headers: { 'Idempotency-Key': a.idempotencyKey },
        body: JSON.stringify({ quantity: a.quantity }),
      }
    );
  } catch (e) {
    if (e instanceof V2Error && e.status === 409) a.attemptKeyRef.current = null;
    toast.error(e instanceof V2Error && e.message ? e.message : a.t('결제 중 오류가 발생했습니다.'));
    return;
  }

  const amount = Number(prep.amountKrw);
  if (!Number.isSafeInteger(amount) || amount <= 0 || !prep.paymentId) {
    toast.error(a.t('결제 정보를 준비하지 못했습니다.'));
    return;
  }

  const confirmMsg = a
    .t('이번 결제 금액: {amount}원 (부가세 포함). 진행할까요?')
    .replace('{amount}', new Intl.NumberFormat('ko-KR').format(amount));
  if (!window.confirm(confirmMsg)) { a.attemptKeyRef.current = null; return; }

  const res = await a.requestCardPayment(prep.paymentId, prep.orderName, amount);
  if (res == null) return;
  if (res.code != null) {
    toast.error('결제 실패: ' + res.message);
    return;
  }

  let out: { status?: string };
  try {
    out = await v2Fetch<{ status?: string }>('/api/v2/billing/payments/verify', {
      method: 'POST',
      body: JSON.stringify({ paymentId: prep.paymentId }),
    });
  } catch {
    toast.error(a.t('결제 확인에 실패했습니다. 잠시 후 새로고침해 주세요.'));
    return;
  }

  if (out.status === 'PAID') {
    a.attemptKeyRef.current = null;
    toast.success(
      a.t('{n}개 토큰이 충전되었어요.').replace('{n}', new Intl.NumberFormat('ko-KR').format(a.quantity))
    );
    setTimeout(() => window.location.reload(), 1500);
  } else if (out.status === 'PENDING') {
    toast.info(a.t('결제를 확인하고 있어요. 잠시 후 새로고침해 주세요.'));
  } else {
    toast.error(a.t('결제가 승인되지 않았습니다.'));
  }
}

export async function chargeTokensV2(a: {
  quantity: number;
  keyRef: { current: string | null };
  setIsChargingTokens: (v: boolean) => void;
  requestCardPayment: CardPay;
  t: (k: string) => string;
}): Promise<void> {
  if (!a.keyRef.current) a.keyRef.current = crypto.randomUUID();
  a.setIsChargingTokens(true);
  try {
    await runV2TokenPurchase({
      quantity: a.quantity,
      idempotencyKey: a.keyRef.current,
      attemptKeyRef: a.keyRef,
      requestCardPayment: a.requestCardPayment,
      t: a.t,
    });
  } finally {
    a.setIsChargingTokens(false);
  }
}
