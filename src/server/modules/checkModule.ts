// src/server/modules/checkModule.ts
// 라우트 접근 시 모듈 활성화 여부 검증 (PGR24-WL4)

import type { PoolClient } from 'pg';
import { readModuleAccess, ModuleAccess } from './readModules';
import { HttpError } from '@/server/http/errors';

/**
 * 모듈이 활성화되어 있는지 단언합니다. 비활성화된 경우 403 MODULE_DISABLED,
 * READ_ONLY 시 쓰기 요청은 403 MODULE_READ_ONLY를 던집니다.
 */
export async function assertModuleEnabled(
  client: PoolClient,
  companyId: string,
  moduleId: string,
  method: string = 'POST'
): Promise<void> {
  let access: ModuleAccess;
  try {
    access = await readModuleAccess(client, companyId, moduleId);
  } catch (err: any) {
    if (err instanceof HttpError) throw err;
    throw new HttpError(503, 'MODULE_CHECK_FAILED', '모듈 활성화 여부를 확인할 수 없습니다');
  }
  if (access === 'OFF') {
    throw new HttpError(403, 'MODULE_DISABLED', '비활성화된 모듈입니다');
  }
  if (access === 'READ_ONLY' && !['GET', 'HEAD'].includes(method.toUpperCase())) {
    throw new HttpError(403, 'MODULE_READ_ONLY', '읽기 전용 모듈입니다');
  }
}
