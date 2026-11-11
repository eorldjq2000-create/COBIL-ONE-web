import type { PoolClient } from 'pg';
import { MODULE_CATALOG } from '../../../lib/subscription/moduleCatalog';

export const MODULE_PRICE_MAX = 10_000_000;

export const MODULE_PRICE_DEFAULTS: Record<string, number> = Object.fromEntries(
  MODULE_CATALOG.map((m) => [`billing.module_price_${m.id}`, m.price])
);

export async function getModulePrices(client: PoolClient): Promise<Record<string, number>> {
  const prices: Record<string, number> = {};
  for (const m of MODULE_CATALOG) {
    const settingKey = `billing.module_price_${m.id}`;
    const res = await client.query('SELECT app.platform_setting_get($1) AS v', [settingKey]);
    const v = res.rows[0]?.v;
    if (typeof v === 'number' && Number.isInteger(v) && v >= 0 && v <= MODULE_PRICE_MAX) {
      prices[m.id] = v;
    } else {
      prices[m.id] = m.price;
    }
  }
  return prices;
}
