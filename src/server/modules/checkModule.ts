// src/server/modules/checkModule.ts
// 라우트 접근 시 모듈 활성화 여부 검증 (PGR24-WL4)

import type { PoolClient } from 'pg';
import { isModuleEnabled } from './readModules';
import { HttpError } from '@/server/http/errors';

/**
 * 모듈이 활성화되어 있는지 단언합니다. 비활성화된 경우 403 MODULE_DISABLED를 던집니다.
 */
export async function assertModuleEnabled(
  client: PoolClient,
  companyId: string,
  moduleId: string
): Promise<void> {
  const enabled = await isModuleEnabled(client, companyId, moduleId);
  if (!enabled) {
    throw new HttpError(403, 'MODULE_DISABLED', '비활성화된 모듈입니다');
  }
}
