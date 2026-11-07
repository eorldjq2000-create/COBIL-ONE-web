import type { RouteContext } from '@/server/http/types';
import { HttpError } from '@/server/http/errors';

export function requireCompanyScope(ctx: RouteContext<unknown>) {
  if (ctx.branchId) throw new HttpError(403, 'VAT_COMPANY_SCOPE_REQUIRED', '사업장 전체 집계 권한이 필요합니다');
}

export function vatConflict(code: string): never {
  throw new HttpError(409, code, '부가세 집계 입력 또는 신고 상태를 확인해 주세요');
}
