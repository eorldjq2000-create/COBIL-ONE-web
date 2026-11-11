import type { PoolClient } from 'pg';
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
