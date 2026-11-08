import type { RouteContext } from '@/server/http/types';
import { dependencyBlocked, requirePathId } from './schema';

export async function queueParcel(_ctx: RouteContext): Promise<never> {
  // 업체 요청 식별자·조회 복구·lease 계약 없이 작업만 쌓으면 재시도 시 중복 발행된다.
  return dependencyBlocked('LOGISTICS_PARCEL_EXECUTOR_REQUIRED');
}

export async function retryParcel(ctx: RouteContext): Promise<never> {
  requirePathId(ctx.params.id);
  return dependencyBlocked('LOGISTICS_PARCEL_EXECUTOR_REQUIRED');
}
