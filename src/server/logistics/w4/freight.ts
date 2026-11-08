import type { RouteContext } from '@/server/http/types';
import { dependencyBlocked, requirePathId } from './schema';

export async function closeFreight(ctx: RouteContext): Promise<never> {
  requirePathId(ctx.params.id);
  // 매출 전표 함수를 운임 비용 전표로 재사용하거나 확정 상태만 먼저 쓰지 않는다.
  return dependencyBlocked('LOGISTICS_FREIGHT_JOURNAL_CONTRACT_REQUIRED');
}
