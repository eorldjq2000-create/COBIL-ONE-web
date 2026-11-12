import type { PoolClient } from 'pg';
import { z } from 'zod';
import { HttpError } from '@/server/http/errors';
import { readCompanyModules } from '../modules/readModules';

const flagKeys = ['isAutoScrapingReady', 'isDemoMode', 'isAutoPayReady'] as const;
export type CompanyFlags = Partial<Record<typeof flagKeys[number], boolean>>;

export async function readFeatureFlags(client: PoolClient, companyId: string) {
  const modules = await readCompanyModules(client, companyId);
  const ro = await client.query<{ read_only: boolean }>(
    "SELECT EXISTS (SELECT 1 FROM app.company_feature_module WHERE company_id = $1 AND access_mode = 'READ_ONLY' AND module_id NOT IN ('C', 'B', 'Z', 'X', 'AD')) AS read_only",
    [companyId],
  );
  const readOnly = ro.rows[0]?.read_only === true;
  const result = await client.query<{ value: unknown }>(`SELECT value FROM app.company_setting
    WHERE company_id=$1 AND setting_key='feature_flags' AND cancelled_at IS NULL
      AND effective_from <= CURRENT_TIMESTAMP AND (effective_to IS NULL OR effective_to > CURRENT_TIMESTAMP)
    ORDER BY effective_from DESC, id DESC LIMIT 1`, [companyId]);
  if (!result.rows.length) return { flags: {}, status: 'absent' as const, modules, readOnly };
  const parsed = z.record(z.string(), z.unknown()).safeParse(result.rows[0].value);
  if (!parsed.success) throw new HttpError(503, 'FLAGS_UNAVAILABLE', '기능 설정을 확인할 수 없습니다');
  const flags: CompanyFlags = {};
  for (const key of flagKeys) if (typeof parsed.data[key] === 'boolean') flags[key] = parsed.data[key];
  return { flags, status: 'configured' as const, modules, readOnly };
}
