import type { PoolClient } from 'pg';
import type { QuoteInput, QuoteAddons } from './types';
import { HttpError } from '@/server/http/errors';
import { ADDON_CATALOG } from '@/lib/subscription/moduleCatalog';
import { getModulePrices, MODULE_PRICE_MAX } from './modules/modulePrices';
import { evaluateCoupon } from './coupons/couponStore';
import { normalizeCouponError } from '@/lib/billing/coupons/couponErrorNormalize';

export const CHECKOUT_EXTENDED_KEY = 'billing.checkout_extended';
export const EXTRA_SEAT_PRICE_KEY = 'billing.extra_seat_price';

export function hasExtendedFields(input: QuoteInput): boolean {
  return input.couponCode !== undefined || input.addons !== undefined || input.extraSeats !== undefined;
}

export async function assertExtendedAllowed(
  client: PoolClient,
  input: QuoteInput,
  opts?: { renewal?: boolean }
): Promise<void> {
  if (!hasExtendedFields(input)) {
    return;
  }
  if (!opts?.renewal) {
    const res = await client.query('SELECT app.platform_setting_get($1) AS v', [CHECKOUT_EXTENDED_KEY]);
    if (res.rows[0]?.v !== true) {
      throw new HttpError(400, 'CHECKOUT_FIELD_NOT_ENABLED', '아직 사용할 수 없는 결제 항목입니다');
    }
  }
  if (input.prorate === true && input.couponCode !== undefined) {
    throw new HttpError(400, 'QUOTE_UNAVAILABLE', '일할 결제에는 아직 쓸 수 없는 항목입니다');
  }
}

export async function priceAddons(client: PoolClient, addons: QuoteAddons | undefined): Promise<bigint> {
  if (!addons) {
    return BigInt(0);
  }
  let total = BigInt(0);

  if (addons.addon_hometax !== undefined) {
    const res = await client.query('SELECT app.platform_setting_get($1) AS v', ['billing.module_price_addon_hometax']);
    const v = res.rows[0]?.v;
    const unitPrice = typeof v === 'number' && Number.isInteger(v) && v >= 0 && v <= MODULE_PRICE_MAX
      ? BigInt(v)
      : BigInt(ADDON_CATALOG.find((a) => a.id === 'addon_hometax')!.price);
    total += unitPrice * BigInt(addons.addon_hometax);
  }

  if (addons.addon_bank !== undefined) {
    const res = await client.query('SELECT app.platform_setting_get($1) AS v', ['billing.module_price_addon_bank']);
    const v = res.rows[0]?.v;
    const unitPrice = typeof v === 'number' && Number.isInteger(v) && v >= 0 && v <= MODULE_PRICE_MAX
      ? BigInt(v)
      : BigInt(ADDON_CATALOG.find((a) => a.id === 'addon_bank')!.price);
    total += unitPrice * BigInt(addons.addon_bank);
  }

  return total;
}

export async function extraSeatUnitPrice(client: PoolClient): Promise<bigint | null> {
  const res = await client.query('SELECT app.platform_setting_get($1) AS v', [EXTRA_SEAT_PRICE_KEY]);
  const v = res.rows[0]?.v;
  if (typeof v === 'number' && Number.isInteger(v) && v >= 1 && v <= 10_000_000) {
    return BigInt(v);
  }
  return null;
}

export async function priceExtraSeats(
  client: PoolClient,
  companyId: string,
  extraSeats: number | undefined,
  maxStaff: number | null,
  perSeatPlan: boolean
): Promise<bigint> {
  if (extraSeats === undefined) {
    return BigInt(0);
  }
  if (maxStaff === null) {
    throw new HttpError(400, 'QUOTE_UNAVAILABLE', '좌석 제한이 없는 요금제입니다');
  }
  if (perSeatPlan) {
    throw new HttpError(400, 'QUOTE_UNAVAILABLE', '좌석당 요금제에는 추가 좌석을 살 수 없습니다');
  }

  const unitPrice = await extraSeatUnitPrice(client);
  if (unitPrice === null) {
    throw new HttpError(409, 'EXTRA_SEATS_NOT_FOR_SALE', '추가 좌석을 판매하지 않습니다');
  }

  const subRes = await client.query(
    `SELECT id FROM app.subscription
     WHERE company_id = $1 AND status = 'ACTIVE' AND cancelled_at IS NULL
     ORDER BY starts_on DESC
     LIMIT 1`,
    [companyId]
  );

  let assignedCount = 0;
  if (subRes.rows.length > 0) {
    const subId = subRes.rows[0].id;
    const assignRes = await client.query(
      `SELECT COUNT(*)::int AS count FROM app.seat_assignment
       WHERE company_id = $1 AND subscription_id = $2 AND cancelled_at IS NULL
         AND assigned_at <= clock_timestamp()
         AND (released_at IS NULL OR released_at > clock_timestamp())`,
      [companyId, subId]
    );
    assignedCount = Number(assignRes.rows[0]?.count ?? 0);
  }

  if (assignedCount > maxStaff + extraSeats) {
    throw new HttpError(409, 'SEAT_BELOW_ASSIGNED', '배정된 인원보다 좌석을 줄일 수 없습니다');
  }

  return unitPrice * BigInt(extraSeats);
}

export async function applyCoupon(
  client: PoolClient,
  code: string,
  listAmountKrw: bigint,
  modules: string[] | undefined
): Promise<{ couponCode: string; couponId: string; discountKrw: bigint }> {
  const selectedModules = Object.fromEntries((modules ?? []).map((m) => [m, true]));
  const modulePrices = await getModulePrices(client);
  const r = await evaluateCoupon(client, {
    code,
    baseAmount: Number(listAmountKrw),
    selectedModules,
    modulePrices,
  });

  if (!r.valid) {
    const n = normalizeCouponError({ error: r.errorCode });
    throw new HttpError(n.status, n.error, n.message);
  }

  return {
    couponCode: code.trim().toUpperCase(),
    couponId: r.couponId!,
    discountKrw: BigInt(r.discountAmount),
  };
}
