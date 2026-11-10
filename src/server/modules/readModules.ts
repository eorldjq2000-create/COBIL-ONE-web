// src/server/modules/readModules.ts
// 회사별 기능 모듈 활성화 상태 조회 (PGR24-WL4)

import type { PoolClient } from 'pg';
import { getDefaultModuleFlags, W4ModuleId, normalizeModuleId } from './catalog';

/**
 * 특정 회사의 W4 모듈 활성화 상태를 조회합니다.
 * DB에 명시적 설정이 없는 모듈은 기본값(true)으로 간주됩니다.
 * 'C'(Core) 모듈은 어떤 경우에도 true(켜짐)를 유지합니다.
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
        if (modId === 'C') {
          flags[modId] = true;
        } else {
          flags[modId] = Boolean(row.enabled);
        }
      }
    }
  } catch (err: any) {
    // 마이그레이션 미적용 또는 테이블 부재(42P01) 시에만 안전하게 기본값(전부 켜짐) 반환
    if (err?.code === '42P01') {
      return flags;
    }
    // 그 밖의 모든 DB 에러는 fail-open을 방지하기 위해 상위로 throw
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
  const normalized = normalizeModuleId(moduleId);
  if (!normalized) return true; // 등록되지 않은 모듈 키는 통과
  if (normalized === 'C') return true; // Core는 항상 켜짐

  const modules = await readCompanyModules(client, companyId);
  return modules[normalized] !== false;
}
