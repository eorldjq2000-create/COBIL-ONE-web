import { dependencyBlocked } from './schema';

// 공개 토큰을 직원 JWT나 서비스 계정으로 대체하지 않는다.
// C가 배차/기사/회사/동작/만료/철회를 제한하는 principal을 제공할 때까지 접근을 닫는다.
export function requireDriverPrincipal(): never {
  return dependencyBlocked('LOGISTICS_DRIVER_PRINCIPAL_REQUIRED');
}
