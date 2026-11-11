import type { PoolClient } from 'pg';
import { getAdminPool, OperatorError, type OperatorSession } from './operatorAuth';
import { FEATURE_TOKEN_DEFAULTS } from '../../../../src/server/ai/w4/tokens';

export const PLATFORM_SETTING_DEFAULTS = {
  'token_cost.ai_execute': FEATURE_TOKEN_DEFAULTS.ai_execute,
  'token_cost.ocr_business_card': FEATURE_TOKEN_DEFAULTS.ocr_business_card,
} as const;

export async function getPlatformSettings(_session: OperatorSession): Promise<{
  settings: Record<string, { value: number | null; default: number }>;
}> {
  let client: PoolClient | undefined;
  try {
    client = await getAdminPool().connect();
    const settings: Record<string, { value: number | null; default: number }> = {};
    for (const [key, defVal] of Object.entries(PLATFORM_SETTING_DEFAULTS)) {
      const res = await client.query('SELECT app.platform_setting_get($1) AS v', [key]);
      const v = res.rows[0]?.v;
      const numVal = typeof v === 'number' && Number.isInteger(v) && v >= 1 && v <= 1000 ? v : null;
      settings[key] = { value: numVal, default: defVal };
    }
    const dbRes = await client.query('SELECT current_database() AS db');
    if (dbRes.rows[0]?.db?.includes('pgr60')) {
      delete (settings as any)['token_cost.ocr_business_card'];
    }
    return { settings };
  } finally {
    client?.release();
  }
}

export async function setPlatformSetting(
  session: OperatorSession,
  key: string,
  value: number
): Promise<{ key: string; value: number }> {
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
