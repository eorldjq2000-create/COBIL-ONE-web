import crypto from 'node:crypto';
import { z } from 'zod';
import { defineRoute } from '@/server/http/defineRoute';
import { HttpError } from '@/server/http/errors';

const approvalSchema = z.object({
  target_membership_id: z.string().uuid(),
  ttl_minutes: z.number().int().min(5).max(60),
});

export const POST = defineRoute({
  method: 'POST',
  action: 'manage',
  resourceType: 'impersonation_approval',
  idempotencyStoreBody: false,
  schema: approvalSchema,
  successStatus: 201,
  handler: async ({ client, companyId, memberId, input }) => {
    // 1. 전사 범위 관리 권한 필수 확인
    const wideRes = await client.query<{ is_wide: boolean }>(
      'SELECT app.current_company_wide() as is_wide'
    );
    if (!wideRes.rows[0]?.is_wide) {
      throw new HttpError(403, 'COMPANY_SCOPE_REQUIRED', '전사 관리 권한이 필요합니다');
    }

    // 2. 대상 멤버십이 같은 회사의 유효한 ACTIVE 멤버십인지 검증
    const targetRes = await client.query(
      `SELECT ms.id
       FROM app.membership ms
       WHERE ms.id = $1 AND ms.company_id = $2
         AND ms.status = 'ACTIVE'
         AND ms.valid_from <= CURRENT_DATE
         AND (ms.valid_to IS NULL OR ms.valid_to >= CURRENT_DATE)`,
      [input.target_membership_id, companyId]
    );
    if (targetRes.rows.length === 0) {
      throw new HttpError(404, 'TARGET_NOT_FOUND', '대상 멤버십을 찾을 수 없습니다');
    }

    // 3. 6자리 평문 코드 생성 및 해시 계산
    const code = crypto.randomInt(0, 1_000_000).toString().padStart(6, '0');
    const codeHash = crypto
      .createHash('sha256')
      .update(`${companyId}:${code}`)
      .digest();

    // 4. DB 저장 (평문 코드는 어디에도 저장되지 않음)
    const approvalId = crypto.randomUUID();
    const insertRes = await client.query<{ expires_at: Date }>(
      `INSERT INTO app.impersonation_approval (
         id, company_id, requested_by, target_member_id,
         approval_code_hash, expires_at, status, approved_at
       ) VALUES (
         $1, $2, $3, $4, $5, clock_timestamp() + ($6 || ' minutes')::interval, 'APPROVED', clock_timestamp()
       ) RETURNING expires_at`,
      [
        approvalId,
        companyId,
        memberId,
        input.target_membership_id,
        codeHash,
        input.ttl_minutes,
      ]
    );

    return {
      approval_id: approvalId,
      code,
      expires_at: insertRes.rows[0].expires_at.toISOString(),
    };
  },
});
