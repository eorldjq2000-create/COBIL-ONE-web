import type { RouteContext } from '@/server/http/types';
import { requireDriverPrincipal } from './driverToken';

export async function readDriverDispatch(_ctx: RouteContext): Promise<never> {
  return requireDriverPrincipal();
}

export async function completeDriverDispatch(_ctx: RouteContext): Promise<never> {
  // 파일 AVAILABLE/owner 검증과 완료 DML도 제한 principal의 같은 트랜잭션이어야 한다.
  return requireDriverPrincipal();
}
