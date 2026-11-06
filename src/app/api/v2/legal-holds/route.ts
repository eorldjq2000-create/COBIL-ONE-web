import { z } from 'zod';
import crypto from 'node:crypto';
import { defineRoute } from '@/server/http/defineRoute';
import { todayKst } from '@/server/time/kstDate';
import { nextDocumentNo } from '@/server/db/documentNo';

const CreateLegalHoldSchema = z
  .object({
    resource_type: z.string().min(1),
    resource_id: z.string().uuid().optional(),
    data_class: z.string().min(1).optional(),
    reason: z.string().min(1).max(500),
  })
  .refine(
    (data) => Boolean(data.resource_id || data.data_class),
    { message: 'resource_id 또는 data_class 중 하나 이상은 필수입니다' }
  );

export const POST = defineRoute({
  method: 'POST',
  action: 'manage',
  resourceType: 'legal_hold',
  schema: CreateLegalHoldSchema,
  successStatus: 201,
  handler: async (ctx) => {
    const { client, companyId, branchId, input } = ctx;

    // 법적보존 생성과 파기 실행 직렬화를 위한 advisory xact lock
    await client.query(
      "SELECT pg_advisory_xact_lock(hashtextextended('legal_hold:' || $1::text, 0))",
      [companyId]
    );

    const today = todayKst();
    const holdNo = await nextDocumentNo(client, 'LH', null, today);
    const holdId = crypto.randomUUID();

    const insertRes = await client.query(
      `INSERT INTO app.legal_hold (
        id, company_id, branch_id, hold_no, resource_type,
        resource_id, data_class, reason, starts_at, status
      ) VALUES ($1, $2, $3, $4, $5, $6, $7, $8, clock_timestamp(), 'ACTIVE')
      RETURNING *`,
      [
        holdId,
        companyId,
        branchId,
        holdNo,
        input.resource_type,
        input.resource_id || null,
        input.data_class || null,
        input.reason,
      ]
    );

    return {
      legal_hold: insertRes.rows[0],
    };
  },
});
