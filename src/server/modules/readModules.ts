// src/server/modules/readModules.ts
// 회사별 기능 모듈 활성화 상태 조회 (PGR24-WL4)

import type { PoolClient } from 'pg';
import { getDefaultModuleFlags, W4ModuleId, normalizeModuleId, ALWAYS_ON_W4_MODULE_IDS } from './catalog';
import { HttpError } from '@/server/http/errors';

export type ModuleAccess = 'ON' | 'READ_ONLY' | 'OFF';

export async function readModuleAccess(
  client: PoolClient,
  companyId: string,
  moduleId: string
): Promise<ModuleAccess> {
  const normalized = normalizeModuleId(moduleId);
  if (!normalized) return 'OFF';
  if (ALWAYS_ON_W4_MODULE_IDS.includes(normalized)) return 'ON';

  try {
    const res = await client.query<{ enabled: boolean; access_mode: string }>(
      `SELECT enabled, access_mode FROM app.company_feature_module WHERE company_id = $1 AND module_id = $2`,
      [companyId, normalized]
    );
    if (res.rows.length === 0 || !res.rows[0].enabled) return 'OFF';
    if (res.rows[0].access_mode === 'READ_ONLY') return 'READ_ONLY';
    return 'ON';
  } catch (err: any) {
    if (err?.code === '42P01') {
      throw new HttpError(503, 'MODULE_STATE_UNAVAILABLE', '모듈 상태를 확인할 수 없습니다');
    }
    throw err;
  }
}

/**
 * 특정 회사의 W4 모듈 활성화 상태를 조회합니다.
 * 행이 없는 모듈은 꺼짐, 늘 켜짐 5개는 항상 켜짐.
 */
export async function readCompanyModules(
  client: PoolClient,
  companyId: string
): Promise<Record<W4ModuleId, boolean>> {
  const flags = getDefaultModuleFlags();
  try {
    const res = await client.query<{ module_id: string; enabled: boolean }>(
      `SELECT module_id, enabled FROM app.company_feature_module WHERE company_id = $1`,
      [companyId]
    );
    for (const row of res.rows) {
      const modId = normalizeModuleId(row.module_id);
      if (modId) {
        if (ALWAYS_ON_W4_MODULE_IDS.includes(modId)) {
          flags[modId] = true;
        } else {
          flags[modId] = Boolean(row.enabled);
        }
      }
    }
    for (const modId of ALWAYS_ON_W4_MODULE_IDS) {
      flags[modId] = true;
    }
  } catch (err: any) {
    if (err?.code === '42P01') {
      throw new HttpError(503, 'MODULE_STATE_UNAVAILABLE', '모듈 상태를 확인할 수 없습니다');
    }
    throw err;
  }
  return flags;
}

/**
 * 특정 회사의 특정 모듈이 활성화되어 있는지 확인합니다.
 */
export async function isModuleEnabled(
  client: PoolClient,
  companyId: string,
  moduleId: string
): Promise<boolean> {
  return (await readModuleAccess(client, companyId, moduleId)) !== 'OFF';
}
