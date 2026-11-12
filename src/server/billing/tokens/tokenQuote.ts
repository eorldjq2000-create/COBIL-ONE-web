import { z } from 'zod';
import type { PoolClient } from 'pg';
import { HttpError } from '@/server/http/errors';

export const TOKEN_PRICE_MILLI_DEFAULT = 1500;
export const TOKEN_DISCOUNT_MID_DEFAULT = 10;
export const TOKEN_DISCOUNT_HIGH_DEFAULT = 15;
export const TOKEN_MAX_QUANTITY_DEFAULT = 1_000_000;
export const TOKEN_TIER_MID = 5000;
export const TOKEN_TIER_HIGH = 10000;
export const TOKEN_UNIT = 100;

export const tokenQuoteQuerySchema = z
  .object({ quantity: z.string().regex(/^[0-9]{1,9}$/) })
  .strict();

export const tokenPrepareSchema = z.object({ quantity: z.number() }).strict();

export type TokenQuote = {
  quantity: number;
  unitPriceMilli: number;
  discountRate: number;
  supplyKrw: string;
  vatKrw: string;
  totalKrw: string;
  currency: 'KRW';
  cheaperQuantity: number | null;
};

async function readIntSetting(
  client: PoolClient,
  key: string,
  min: number,
  max: number,
  defaultVal: number
): Promise<number> {
  const res = await client.query('SELECT app.platform_setting_get($1) AS v', [key]);
  const v = res.rows[0]?.v;
  if (v === null || v === undefined) {
    return defaultVal;
  }
  if (typeof v === 'number' && Number.isInteger(v) && v >= min && v <= max) {
    return v;
  }
  throw new HttpError(500, 'TOKEN_PRICE_CONFIG_INVALID', 'AI 토큰 가격 설정이 올바르지 않습니다');
}

export async function calculateTokenQuote(
  client: PoolClient,
  quantity: number
): Promise<TokenQuote> {
  const priceMilli = await readIntSetting(client, 'billing.token_price_milli_krw', 1, 100000, TOKEN_PRICE_MILLI_DEFAULT);
  const midDiscount = await readIntSetting(client, 'billing.token_discount_pct_mid', 0, 90, TOKEN_DISCOUNT_MID_DEFAULT);
  const highDiscount = await readIntSetting(client, 'billing.token_discount_pct_high', 0, 90, TOKEN_DISCOUNT_HIGH_DEFAULT);
  const maxQty = await readIntSetting(client, 'billing.token_max_quantity', 100, 10000000, TOKEN_MAX_QUANTITY_DEFAULT);

  if (
    !Number.isSafeInteger(quantity) ||
    quantity < TOKEN_UNIT ||
    quantity % TOKEN_UNIT !== 0 ||
    quantity > maxQty
  ) {
    throw new HttpError(400, 'TOKEN_QUANTITY_INVALID', '수량은 100개 단위로 100개 이상 입력해 주세요');
  }

  const rateFor = (q: number) =>
    q >= TOKEN_TIER_HIGH ? highDiscount : q >= TOKEN_TIER_MID ? midDiscount : 0;
  const discountRate = rateFor(quantity);

  const calcTotal = (q: number, rate: number): bigint =>
    (BigInt(q) * BigInt(priceMilli) * BigInt(100 - rate)) / BigInt(100000);

  const total = calcTotal(quantity, discountRate);
  const vat = total / BigInt(11);
  const supply = total - vat;

  let cheaperQuantity: number | null = null;
  for (const tier of [TOKEN_TIER_MID, TOKEN_TIER_HIGH]) {
    if (tier > quantity && tier <= maxQty && calcTotal(tier, rateFor(tier)) <= total) {
      cheaperQuantity = tier;
      break;
    }
  }

  return {
    quantity,
    unitPriceMilli: priceMilli,
    discountRate,
    supplyKrw: supply.toString(),
    vatKrw: vat.toString(),
    totalKrw: total.toString(),
    currency: 'KRW',
    cheaperQuantity,
  };
}
