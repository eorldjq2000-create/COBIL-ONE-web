import type { PoolClient } from 'pg';
import type { QuoteInput, QuoteOutput } from './types';
import { quoteInputSchema } from './schemas';
import { HttpError } from '@/server/http/errors';

export async function calculateQuote(
  client: PoolClient,
  companyId: string,
  rawInput: QuoteInput
): Promise<QuoteOutput> {
  const input = quoteInputSchema.parse(rawInput);

  const planRes = await client.query(
    `SELECT id, plan_code, version_no, price_krw, features, valid_from::text, valid_to::text
     FROM app.plan_version
     WHERE company_id = $1 AND id = $2 AND cancelled_at IS NULL`,
    [companyId, input.planVersionId]
  );
  const plan = planRes.rows[0];
  if (!plan) {
    throw new HttpError(400, 'QUOTE_UNAVAILABLE', '해당 플랜 버전을 찾을 수 없습니다');
  }

  // 기간 검증 (KST date)
  if (plan.valid_from > input.startsOn || (plan.valid_to && plan.valid_to < input.endsOn)) {
    throw new HttpError(400, 'QUOTE_UNAVAILABLE', '플랜의 유효 기간을 벗어난 견적 요청입니다');
  }

  // 기능 한도(features) 검증
  const features = (plan.features || {}) as Record<string, unknown>;
  const maxStaff = typeof features.maxStaff === 'number' ? features.maxStaff : null;
  const minStaff = typeof features.minStaff === 'number' ? features.minStaff : null;
  if (maxStaff !== null && input.seats > maxStaff) {
    throw new HttpError(400, 'QUOTE_UNAVAILABLE', '요청 좌석 수가 플랜의 최대 허용 한도를 초과했습니다');
  }
  if (minStaff !== null && input.seats < minStaff) {
    throw new HttpError(400, 'QUOTE_UNAVAILABLE', '요청 좌석 수가 플랜의 최소 요구 한도에 미달합니다');
  }

  // 공급가액(amountKrw) 계산 - 원 단위 bigint 정수 산식
  let amountKrw: bigint;
  if (features.per_seat_price_krw !== undefined || features.perSeatPriceKrw !== undefined) {
    const perSeat = BigInt((features.per_seat_price_krw ?? features.perSeatPriceKrw) as number | string);
    amountKrw = perSeat * BigInt(input.seats);
  } else if (features.pricing_model === 'PER_SEAT') {
    amountKrw = BigInt(plan.price_krw) * BigInt(input.seats);
  } else {
    amountKrw = BigInt(plan.price_krw);
  }

  // 부가세율(taxRate) 정책 조회
  let taxRate: number | null = null;
  if (features.tax_rate !== undefined || features.taxRate !== undefined) {
    taxRate = Number(features.tax_rate ?? features.taxRate);
  } else {
    const taxRes = await client.query(
      `SELECT rate FROM app.tax_code
       WHERE company_id = $1 AND cancelled_at IS NULL
         AND valid_from <= $2::date AND (valid_to IS NULL OR valid_to >= $2::date)
       ORDER BY (code = 'VAT10' OR code = 'VAT') DESC, valid_from DESC
       LIMIT 1`,
      [companyId, input.startsOn]
    );
    if (taxRes.rows.length > 0) {
      taxRate = Number(taxRes.rows[0].rate);
    }
  }

  if (taxRate === null || isNaN(taxRate)) {
    throw new HttpError(400, 'QUOTE_UNAVAILABLE', '적용 가능한 세무 정책(세율)이 없습니다');
  }

  const basisPoints = BigInt(Math.round(taxRate * 10000));
  const taxAmountKrw = (amountKrw * basisPoints) / BigInt(10000);
  const totalKrw = amountKrw + taxAmountKrw;

  return {
    companyId,
    planVersionId: plan.id,
    seats: input.seats,
    startsOn: input.startsOn,
    endsOn: input.endsOn,
    currency: 'KRW',
    amountKrw: amountKrw.toString(),
    taxAmountKrw: taxAmountKrw.toString(),
    totalKrw: totalKrw.toString(),
  };
}
