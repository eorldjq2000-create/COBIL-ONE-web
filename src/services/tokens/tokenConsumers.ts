import { getBalanceForPrecheck } from './tokenPrecheck';
import { consumeTokens } from './tokenLedger';
import { getTaxInvoiceTokensPerIssue } from '@/lib/billing/pricingDefaults';

export interface TaxInvoiceBalanceCheckResult {
  ok: boolean;
  balance: number;
  required: number;
  error?: 'INSUFFICIENT_TOKENS';
  message?: string;
}

export interface ConsumeTaxInvoiceTokensParams {
  invoiceId: string;
  attempt: number;
  uid?: string | null;
  tokens?: number;
}

export interface ConsumeTaxInvoiceTokensResult {
  ok: boolean;
  ledgerId?: string;
  balanceAfter?: number;
  alreadyConsumed?: boolean;
}

/**
 * 세금계산서 발행 전 토큰 잔액 사전 검증 (SPEC §7)
 * - 부족하면 409 INSUFFICIENT_TOKENS 안내 (가짜 발행 방지)
 */
export async function checkTaxInvoiceTokenBalance(
  db: any,
  cc: string,
  requiredTokens?: number
): Promise<TaxInvoiceBalanceCheckResult> {
  const balance = await getBalanceForPrecheck(db, cc);

  let required = requiredTokens;
  if (required === undefined) {
    try {
      const pSnap = await db.collection('SystemConfig').doc('Pricing').get();
      const pData = pSnap.exists ? pSnap.data() : null;
      required = getTaxInvoiceTokensPerIssue(pData);
    } catch {
      required = 200;
    }
  }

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

/**
 * 세금계산서 발행 성공(팝빌 접수 확정) 시 토큰 차감 (SPEC §7)
 * - 멱등 키: 세금계산서 문서 id + 발행 차수
 * - 실패·수동 대기 시에는 차감하지 않음
 */
export async function consumeTaxInvoiceTokens(
  db: any,
  cc: string,
  params: ConsumeTaxInvoiceTokensParams
): Promise<ConsumeTaxInvoiceTokensResult> {
  const { invoiceId, attempt, uid, tokens = 200 } = params;
  const idempotencyKey = `tax-inv-${invoiceId}-attempt-${attempt}`;

  // 멱등성 검사: 이미 동일 멱등 키로 차감된 기록이 있으면 중복 차감하지 않음
  try {
    const q = db
      .collection('Companies')
      .doc(cc)
      .collection('CoinTransactions')
      .where('idempotency_key', '==', idempotencyKey);

    const existingSnap = typeof q.limit === 'function' ? await q.limit(1).get() : await q.get();

    if (!existingSnap.empty) {
      return { ok: true, alreadyConsumed: true };
    }
  } catch {
    // 쿼리 실패 시 차감 진행
  }

  const result = await consumeTokens(db, cc, {
    amount: tokens,
    type: 'TAX_INVOICE_ISSUE',
    description: '전자세금계산서 발행 토큰 차감',
    uid: uid ?? null,
    idempotency_key: idempotencyKey,
    ref: { type: 'TaxInvoices', id: invoiceId },
  });

  return {
    ok: true,
    ledgerId: result.ledgerId,
    balanceAfter: result.balanceAfter,
  };
}
