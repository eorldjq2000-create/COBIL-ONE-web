import { DEFAULT_PRICING, getTaxInvoiceTokensPerIssue } from '@/lib/billing/pricingDefaults';
import { getBalanceForPrecheck } from './tokenPrecheck';

export interface TaxInvoiceBalanceCheckResult {
  ok: boolean;
  balance: number;
  required: number;
  error?: 'INSUFFICIENT_TOKENS';
  message?: string;
}

export interface ReserveTaxInvoiceTokenParams {
  invoiceId: string;
  attempt: number;
  uid?: string | null;
  tokens?: number;
}

export interface ReserveTaxInvoiceTokenResult {
  ok: boolean;
  ledgerId?: string;
  tokens: number;
  alreadyReserved?: boolean;
  idempotencyKey: string;
}

export function getTaxInvoiceIdempotencyKey(invoiceId: string, attempt: number): string {
  return `tax-inv-${invoiceId}-attempt-${attempt}`;
}

/** 요금표 한 곳(SystemConfig/Pricing)에서 세금계산서 발행 단가를 읽는다 */
export async function getTaxInvoiceTokenPrice(reader: any): Promise<number> {
  try {
    const pSnap = await reader.collection('SystemConfig').doc('Pricing').get();
    const pData = pSnap?.exists ? pSnap.data() : null;
    return getTaxInvoiceTokensPerIssue(pData);
  } catch {
    return DEFAULT_PRICING.tax_invoice_tokens_per_issue;
  }
}

/** 세금계산서 발행 전 토큰 잔액 사전 검증 */
export async function checkTaxInvoiceTokenBalance(
  db: any,
  cc: string,
  requiredTokens?: number
): Promise<TaxInvoiceBalanceCheckResult> {
  const balance = await getBalanceForPrecheck(db, cc);
  const required = requiredTokens !== undefined ? requiredTokens : await getTaxInvoiceTokenPrice(db);

  if (balance < required) {
    return {
      ok: false,
      balance,
      required,
      error: 'INSUFFICIENT_TOKENS',
      message: 'AI 토큰 잔액이 부족합니다. 토큰을 충전하거나 발행 대장에 수동 기록하세요.',
    };
  }

  return { ok: true, balance, required };
}
