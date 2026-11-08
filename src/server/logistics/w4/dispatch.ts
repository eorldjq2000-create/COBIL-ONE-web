import type { RouteContext } from '@/server/http/types';
import { dependencyBlocked, requirePathId } from './schema';

export async function createDispatch(_ctx: RouteContext): Promise<never> {
  // dispatch_sheet에 출하 연결·중복 배정 제약이 없다. JSON/outbox로 관계를 숨겨 만들지 않는다.
  return dependencyBlocked('LOGISTICS_DISPATCH_CONTRACT_REQUIRED');
}

export async function releaseDispatch(ctx: RouteContext): Promise<never> {
  requirePathId(ctx.params.id);
  return dependencyBlocked('LOGISTICS_DISPATCH_CONTRACT_REQUIRED');
}
