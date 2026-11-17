import type { PoolClient } from 'pg';
import type { QuoteInput, QuoteOutput } from './types';
import { quoteInputSchema } from './schemas';
import { HttpError } from '@/server/http/errors';
import { calculateModuleQuote, prorateAmountKrw, loadProrationBasis } from './modules/moduleQuote';
import { assertExtendedAllowed, priceAddons, priceExtraSeats, applyCoupon, extraSeatUnitPrice } from './quoteExtras';

export async function calculateQuote(
  client: PoolClient,
  companyId: string,
  rawInput: QuoteInput,
  opts?: { renewal?: boolean }
): Promise<QuoteOutput> {
  const input = quoteInputSchema.parse(rawInput);
  await assertExtendedAllowed(client, input, opts);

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

  if (plan.valid_from > input.startsOn || (plan.valid_to && plan.valid_to < input.endsOn)) {
    throw new HttpError(400, 'QUOTE_UNAVAILABLE', '플랜의 유효 기간을 벗어난 견적 요청입니다');
  }

  const features = (plan.features || {}) as Record<string, unknown>;
  const maxStaff = typeof features.maxStaff === 'number' ? features.maxStaff : null;
  const minStaff = typeof features.minStaff === 'number' ? features.minStaff : null;
  if (maxStaff !== null && input.seats > maxStaff + (input.extraSeats ?? 0)) {
    throw new HttpError(400, 'QUOTE_UNAVAILABLE', '요청 좌석 수가 플랜의 최대 허용 한도를 초과했습니다');
  }
  if (minStaff !== null && input.seats < minStaff) {
    throw new HttpError(400, 'QUOTE_UNAVAILABLE', '요청 좌석 수가 플랜의 최소 요구 한도에 미달합니다');
  }

  let amountKrw: bigint;
  let recurringAmountKrw: bigint | null = null;

  if (input.prorate === true && !input.modules) {
    throw new HttpError(400, 'QUOTE_UNAVAILABLE', '일할 계산에는 모듈 목록이 필요합니다');
  }

  const perSeatPlan = !input.modules && (features.per_seat_price_krw !== undefined || features.perSeatPriceKrw !== undefined || features.pricing_model === 'PER_SEAT');
  const extrasKrw = (await priceAddons(client, input.addons)) + (await priceExtraSeats(client, companyId, input.extraSeats, maxStaff, perSeatPlan));

  if (input.modules) {
    const fullNew = BigInt((await calculateModuleQuote(client, { modules: input.modules.join(',') })).finalPrice);
    recurringAmountKrw = fullNew;
    if (input.prorate === true) {
      const basis = await loadProrationBasis(
        client,
        companyId,
        input.startsOn,
        input.endsOn,
        input.modules,
        input.addons,
        input.extraSeats
      );
      const fullPrev = basis.prevModules.length === 0
        ? BigInt(0)
        : BigInt((await calculateModuleQuote(client, { modules: basis.prevModules.join(',') })).finalPrice);
      const seatUnit = basis.prevExtraSeats > 0 ? await extraSeatUnitPrice(client) : BigInt(0);
      if (seatUnit === null) {
        throw new HttpError(409, 'EXTRA_SEATS_NOT_FOR_SALE', '추가 좌석을 판매하지 않습니다');
      }
      const prorateNew = fullNew + extrasKrw;
      const proratePrev =
        fullPrev +
        (await priceAddons(client, basis.prevAddons)) +
        seatUnit * BigInt(basis.prevExtraSeats);
      amountKrw = prorateAmountKrw(prorateNew, proratePrev, basis.remainingDays, basis.totalDays);
    } else {
      amountKrw = fullNew;
    }
  } else if (features.per_seat_price_krw !== undefined || features.perSeatPriceKrw !== undefined) {
    const perSeat = BigInt((features.per_seat_price_krw ?? features.perSeatPriceKrw) as number | string);
    amountKrw = perSeat * BigInt(input.seats);
  } else if (features.pricing_model === 'PER_SEAT') {
    amountKrw = BigInt(plan.price_krw) * BigInt(input.seats);
  } else {
    amountKrw = BigInt(plan.price_krw);
  }

  if (input.prorate !== true) {
    amountKrw += extrasKrw;
  }
  if (input.modules) {
    recurringAmountKrw = recurringAmountKrw! + extrasKrw;
  }

  const listAmountKrw = amountKrw;
  let c: { couponCode: string; couponId: string; discountKrw: bigint } | undefined;
  if (input.couponCode) {
    c = await applyCoupon(client, input.couponCode, listAmountKrw, input.modules);
    amountKrw = listAmountKrw - c.discountKrw;
    if (recurringAmountKrw === null) {
      recurringAmountKrw = listAmountKrw;
    }
  }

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

  const recurringTotalKrw = recurringAmountKrw !== null
    ? (recurringAmountKrw + (recurringAmountKrw * basisPoints) / BigInt(10000)).toString()
    : undefined;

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
    ...(input.modules ? { modules: [...input.modules], recurringTotalKrw: recurringTotalKrw! } : {}),
    ...(input.prorate === true ? { prorate: true as const } : {}),
    ...(c ? { listAmountKrw: listAmountKrw.toString(), discountKrw: c.discountKrw.toString(), couponCode: c.couponCode, couponId: c.couponId } : {}),
    ...(input.addons && Object.keys(input.addons).length > 0 ? { addons: { ...input.addons } } : {}),
    ...(input.extraSeats ? { extraSeats: input.extraSeats } : {}),
    ...(!input.modules && c ? { recurringTotalKrw: recurringTotalKrw! } : {}),
  };
}
