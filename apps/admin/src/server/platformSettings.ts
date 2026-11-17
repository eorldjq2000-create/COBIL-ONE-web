import type { PoolClient } from 'pg';
import { getAdminPool, OperatorError, type OperatorSession } from './operatorAuth';
import { FEATURE_TOKEN_DEFAULTS } from '../../../../src/server/ai/w4/tokens';
import { MODULE_PRICE_DEFAULTS, MODULE_PRICE_MAX } from '../../../../src/server/billing/modules/modulePrices';

export const PLATFORM_SETTING_DEFAULTS: Record<string, number> = {
  'token_cost.ai_execute': FEATURE_TOKEN_DEFAULTS.ai_execute,
  'token_cost.ocr_business_card': FEATURE_TOKEN_DEFAULTS.ocr_business_card,
  ...MODULE_PRICE_DEFAULTS,
  'billing.extra_seat_price': 0,
};

export const PLATFORM_SETTING_RANGES: Record<string, { min: number; max: number }> = {
  'token_cost.ai_execute': { min: 1, max: 1000 },
  'token_cost.ocr_business_card': { min: 1, max: 1000 },
  ...Object.fromEntries(
    Object.keys(MODULE_PRICE_DEFAULTS).map((k) => [k, { min: 0, max: MODULE_PRICE_MAX }])
  ),
  'billing.extra_seat_price': { min: 1, max: 10000000 },
};

export const PLATFORM_FLAG_DEFAULTS: Record<string, boolean> = {
  'billing.checkout_extended': false,
};

export async function getPlatformSettings(_session: OperatorSession): Promise<{
  settings: Record<string, { value: number | null; default: number }>;
  flags: Record<string, { value: boolean | null; default: boolean }>;
}> {
  let client: PoolClient | undefined;
  try {
    client = await getAdminPool().connect();
    const settings: Record<string, { value: number | null; default: number }> = {};
    for (const [key, defVal] of Object.entries(PLATFORM_SETTING_DEFAULTS)) {
      const res = await client.query('SELECT app.platform_setting_get($1) AS v', [key]);
      const v = res.rows[0]?.v;
      const r = PLATFORM_SETTING_RANGES[key];
      const numVal = typeof v === 'number' && Number.isInteger(v) && r && v >= r.min && v <= r.max ? v : null;
      if (key === 'billing.extra_seat_price' && numVal === null) {
        continue;
      }
      settings[key] = { value: numVal, default: defVal };
    }
    const flags: Record<string, { value: boolean | null; default: boolean }> = {};
    for (const [key, defVal] of Object.entries(PLATFORM_FLAG_DEFAULTS)) {
      const res = await client.query('SELECT app.platform_setting_get($1) AS v', [key]);
      const v = res.rows[0]?.v;
      const boolVal = typeof v === 'boolean' ? v : null;
      flags[key] = { value: boolVal, default: defVal };
    }
    return { settings, flags };
  } finally {
    client?.release();
  }
}

export async function setPlatformSetting(
  session: OperatorSession,
  key: string,
  value: number | boolean
): Promise<{ key: string; value: number | boolean }> {
  let client: PoolClient | undefined;
  try {
    client = await getAdminPool().connect();
    await client.query('BEGIN');
    await client.query(
      'SELECT app.operator_set_platform_setting($1::uuid, $2::text, $3::jsonb) AS data',
      [session.operatorId ?? null, key, JSON.stringify(value)]
    );
    await client.query('COMMIT');
    return { key, value };
  } catch (error: any) {
    await client?.query('ROLLBACK').catch(() => {});
    const msg = error?.message;
    if (msg === 'OPERATOR_INACTIVE') throw new OperatorError(403, 'OPERATOR_INACTIVE');
    if (msg === 'INVALID_REQUEST') throw new OperatorError(400, 'INVALID_REQUEST');
    if (msg === 'AUDIT_UNAVAILABLE') throw new OperatorError(503, 'AUDIT_UNAVAILABLE');
    if (error instanceof OperatorError) throw error;
    throw new OperatorError(503, 'INTERNAL');
  } finally {
    client?.release();
  }
}
