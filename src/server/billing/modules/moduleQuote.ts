import type { PoolClient } from 'pg';
import type { QuoteAddons } from '../types';
import { HttpError } from '@/server/http/errors';
import { MODULE_CATALOG, MODULE_IDS } from '@/lib/subscription/moduleCatalog';
import { computeSubscriptionTotal } from '@/lib/billing/subscriptionPricing';
import { getModulePrices } from './modulePrices';

export interface ModuleQuoteLine {
  module: string;
  price: number;
}

export interface ModuleQuoteOutput {
  lines: ModuleQuoteLine[];
  basePrice: number;
  discountRate: number;
  discountAmount: number;
  finalPrice: number;
  currency: 'KRW';
}

export async function calculateModuleQuote(
  client: PoolClient,
  input: { modules: string }
): Promise<ModuleQuoteOutput> {
  const moduleList = input.modules.split(',');

  const seen = new Set<string>();
  for (const id of moduleList) {
    if (seen.has(id)) {
      throw new HttpError(400, 'DUPLICATE_MODULE', '같은 모듈이 두 번 들어 있습니다');
    }
    seen.add(id);
  }

  const catalogMap = new Map(MODULE_CATALOG.map((m) => [m.id as string, m]));
  for (const id of moduleList) {
    const item = catalogMap.get(id);
    if (!item || !item.sellable) {
      throw new HttpError(400, 'MODULE_NOT_FOR_SALE', '판매하지 않는 모듈입니다');
    }
  }

  if (!seen.has('core')) {
    throw new HttpError(400, 'CORE_MODULE_REQUIRED', '기본 모듈은 모든 구독에 필수입니다');
  }

  const prices = await getModulePrices(client);

  const selectedMap: Record<string, boolean> = {};
  for (const id of moduleList) {
    selectedMap[id] = true;
  }

  const pricingModules = MODULE_CATALOG.map((m) => ({
    id: m.id,
    price: prices[m.id],
    required: false,
  }));

  const totalResult = computeSubscriptionTotal(
    pricingModules,
    selectedMap,
    0,
    MODULE_IDS,
    0
  );

  if (totalResult.invalid) {
    throw new HttpError(400, 'INVALID_QUOTE', '견적을 계산할 수 없습니다');
  }

  const lines: ModuleQuoteLine[] = MODULE_CATALOG.filter((m) => selectedMap[m.id]).map(
    (m) => ({
      module: m.id,
      price: prices[m.id],
    })
  );

  return {
    lines,
    basePrice: totalResult.basePrice,
    discountRate: totalResult.discountRate,
    discountAmount: totalResult.discountAmount,
    finalPrice: totalResult.finalPrice,
    currency: 'KRW',
  };
}

export function prorateAmountKrw(
  fullNewKrw: bigint,
  fullPrevKrw: bigint,
  remainingDays: number,
  totalDays: number
): bigint {
  if (totalDays < 1 || remainingDays < 1 || remainingDays > totalDays) {
    throw new HttpError(400, 'QUOTE_UNAVAILABLE', '일할 계산 기간이 올바르지 않습니다');
  }
  const delta = fullNewKrw > fullPrevKrw ? fullNewKrw - fullPrevKrw : BigInt(0);
  return (delta * BigInt(remainingDays)) / BigInt(totalDays);
}

export async function loadProrationBasis(
  client: PoolClient,
  companyId: string,
  startsOn: string,
  endsOn: string,
  modules: string[],
  addons?: QuoteAddons,
  extraSeats?: number
): Promise<{
  prevModules: string[];
  remainingDays: number;
  totalDays: number;
  prevAddons: QuoteAddons;
  prevExtraSeats: number;
}> {
  const subRes = await client.query(
    `SELECT s.id, s.status, s.starts_on::text AS starts_on, s.ends_on::text AS ends_on,
            (s.ends_on - s.starts_on + 1)::int AS total_days,
            ($3::date - $2::date + 1)::int AS remaining_days,
            (now() AT TIME ZONE 'Asia/Seoul')::date::text AS today
     FROM app.subscription s
     WHERE s.company_id = $1 AND s.cancelled_at IS NULL
     ORDER BY s.starts_on DESC, s.created_at DESC, s.id DESC LIMIT 1`,
    [companyId, startsOn, endsOn]
  );
  const sub = subRes.rows[0];
  if (!sub || sub.status !== 'ACTIVE' || !sub.ends_on) {
    throw new HttpError(400, 'QUOTE_UNAVAILABLE', '일할 계산할 활성 구독이 없습니다');
  }
  if (startsOn !== sub.today) {
    throw new HttpError(400, 'QUOTE_UNAVAILABLE', '일할 계산은 오늘부터만 가능합니다');
  }
  if (endsOn !== sub.ends_on || startsOn < sub.starts_on) {
    throw new HttpError(400, 'QUOTE_UNAVAILABLE', '일할 계산 기간은 현재 구독 기간 안이어야 합니다');
  }

  const prevPayRes = await client.query(
    `SELECT p.quote_snapshot
     FROM app.payment p
     JOIN app.subscription_invoice i ON i.id = p.subscription_invoice_id
     WHERE i.subscription_id = $1 AND p.company_id = $2 AND p.status = 'PAID'
     ORDER BY p.paid_at DESC, p.created_at DESC LIMIT 1`,
    [sub.id, companyId]
  );
  const snapRaw = prevPayRes.rows[0]?.quote_snapshot;
  const snapshot = typeof snapRaw === 'string' ? JSON.parse(snapRaw) : snapRaw;
  const prevModules: string[] = Array.isArray(snapshot?.modules) ? snapshot.modules : [];

  const prevExtraSeats =
    Number.isInteger(snapshot?.extraSeats) && snapshot.extraSeats > 0 ? snapshot.extraSeats : 0;
  const prevAddons: QuoteAddons = {};
  if (snapshot?.addons && typeof snapshot.addons === 'object') {
    for (const k of ['addon_hometax', 'addon_bank'] as const) {
      const val = snapshot.addons[k];
      if (Number.isInteger(val) && val > 0) {
        prevAddons[k] = val;
      }
    }
  }

  for (const m of prevModules) {
    if (!modules.includes(m)) {
      throw new HttpError(400, 'QUOTE_UNAVAILABLE', '보유 모듈을 빼고 일할 결제할 수 없습니다');
    }
  }

  if (
    (extraSeats ?? 0) < prevExtraSeats ||
    (['addon_hometax', 'addon_bank'] as const).some(
      (k) => (addons?.[k] ?? 0) < (prevAddons[k] ?? 0)
    )
  ) {
    throw new HttpError(400, 'QUOTE_UNAVAILABLE', '보유 항목을 줄여 일할 결제할 수 없습니다');
  }

  const hasNewModule = modules.some((m) => !prevModules.includes(m));
  const hasNewExtraSeats = (extraSeats ?? 0) > prevExtraSeats;
  const hasNewAddons = (['addon_hometax', 'addon_bank'] as const).some(
    (k) => (addons?.[k] ?? 0) > (prevAddons[k] ?? 0)
  );

  if (!hasNewModule && !hasNewExtraSeats && !hasNewAddons) {
    throw new HttpError(400, 'QUOTE_UNAVAILABLE', '새로 추가하는 항목이 없습니다');
  }

  return {
    prevModules,
    remainingDays: sub.remaining_days,
    totalDays: sub.total_days,
    prevAddons,
    prevExtraSeats,
  };
}
