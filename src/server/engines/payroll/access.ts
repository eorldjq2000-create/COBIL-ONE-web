import { z } from 'zod';
import type { PoolClient } from 'pg';
import { HttpError } from '@/server/http/errors';
import { invalidInput } from './schema';

export function parseId(value: unknown): string {
  const result = z.string().uuid().safeParse(value);
  if (!result.success) invalidInput();
  return result.data;
}

export async function requirePayrollPermission(client: PoolClient, action: 'approve' | 'read', branch: string | null) {
  const result = await client.query<{ allowed: boolean }>(
    `SELECT app.can(app.current_actor_id(), $1,
      jsonb_build_object('type', 'payroll_result', 'branch_id', $2::uuid)) AS allowed`,
    [action, branch]
  );
  if (!result.rows[0]?.allowed) throw new HttpError(403, 'FORBIDDEN', '급여 처리 권한이 없습니다');
}

export function conflict(): never {
  throw new HttpError(409, 'PAYROLL_CONFLICT', '계산 상태 또는 마감 여부를 확인해 주세요');
}

export function missingRun(): never {
  throw new HttpError(404, 'PAYROLL_NOT_FOUND', '급여 런을 찾을 수 없습니다');
}
