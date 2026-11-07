import { z } from 'zod';
import { HttpError } from '@/server/http/errors';

export const RunSchema = z.object({
  from_date: z.iso.date().refine(value => value >= '0001-01-01'),
  tax_unit_id: z.string().uuid().optional(),
}).strict();

export const ListSchema = z.object({
  tax_unit_id: z.string().uuid().optional(),
  limit: z.coerce.number().int().min(1).max(100).default(50),
}).strict();

export type RunInput = z.infer<typeof RunSchema>;

export interface ValuationScope {
  companyId: string;
  branchId: string | null;
  taxUnitId: string | null;
}

export function scopeValues(scope: ValuationScope) {
  return [scope.companyId, scope.branchId, scope.taxUnitId];
}

export function rejectDuplicateQuery(req: Request) {
  const seen = new Set<string>();
  for (const key of new URL(req.url).searchParams.keys()) {
    if (seen.has(key)) throw new HttpError(400, 'VALIDATION_ERROR', '조회 조건이 중복되었습니다');
    seen.add(key);
  }
}
