import { z } from 'zod';
import crypto from 'node:crypto';
import { defineRoute } from '@/server/http/defineRoute';
import { HttpError } from '@/server/http/errors';
import { todayKst } from '@/server/time/kstDate';
import { nextDocumentNo } from '@/server/db/documentNo';

const CreateDestructionJobSchema = z.object({
  data_class: z.string().min(1),
  cutoff_at: z.string().min(1),
});

export const POST = defineRoute({
  method: 'POST',
  action: 'manage',
  resourceType: 'destruction_job',
  schema: CreateDestructionJobSchema,
  successStatus: 201,
  handler: async (ctx) => {
    const { client, companyId, branchId, memberId, input } = ctx;

    // 1. cutoff_at 미래 여부 검사 (SQL clock_timestamp 대조)
    const futureCheck = await client.query(
      'SELECT ($1::timestamptz > clock_timestamp()) AS is_future',
      [input.cutoff_at]
    );
    if (futureCheck.rows[0].is_future) {
      throw new HttpError(400, 'CUTOFF_IN_FUTURE', '기준일시(cutoff_at)는 미래 시각일 수 없습니다');
    }

    // 2. 유효 정책 확인
    const today = todayKst();
    const policyRes = await client.query(
      `SELECT * FROM app.retention_policy
       WHERE company_id = $1
         AND data_class = $2
         AND valid_from <= $3::date
         AND (valid_to IS NULL OR valid_to >= $3::date)
       ORDER BY valid_from DESC
       LIMIT 1`,
      [companyId, input.data_class, today]
    );

    if (policyRes.rows.length === 0) {
      throw new HttpError(400, 'POLICY_NOT_FOUND', '해당 데이터 분류에 대한 유효한 보존 정책이 없습니다');
    }

    const policy = policyRes.rows[0];
    const jobId = crypto.randomUUID();
    const jobNo = await nextDocumentNo(client, 'DC', null, today);

    // 3. 전문가 확인 필요 시 작업 BLOCKED 생성, item 생성 생략
    if (policy.requires_expert_confirmation) {
      const blockedJob = await client.query(
        `INSERT INTO app.destruction_job (
          id, company_id, branch_id, job_no, cutoff_at, status, created_by
        ) VALUES ($1, $2, $3, $4, $5, 'BLOCKED', $6)
        RETURNING *`,
        [jobId, companyId, branchId, jobNo, input.cutoff_at, memberId]
      );
      return { destruction_job: blockedJob.rows[0] };
    }

    // 4. 일반 정책: REQUESTED 생성 및 대상 file_object 목록화
    const jobRes = await client.query(
      `INSERT INTO app.destruction_job (
        id, company_id, branch_id, job_no, cutoff_at, status, created_by
      ) VALUES ($1, $2, $3, $4, $5, 'REQUESTED', $6)
      RETURNING *`,
      [jobId, companyId, branchId, jobNo, input.cutoff_at, memberId]
    );

    const candidates = await client.query(
      `SELECT id, data_class, retention_until
       FROM app.file_object
       WHERE company_id = $1
         AND data_class = $2
         AND status = 'AVAILABLE'
         AND retention_until IS NOT NULL
         AND retention_until < LEAST($3::date, $4::date)`,
      [companyId, input.data_class, input.cutoff_at, today]
    );

    for (const target of candidates.rows) {
      const holdRes = await client.query(
        `SELECT id FROM app.legal_hold
         WHERE company_id = $1
           AND status = 'ACTIVE'
           AND (
             (resource_type = 'file_object' AND resource_id = $2)
             OR
             (data_class = $3)
           )
         LIMIT 1`,
        [companyId, target.id, target.data_class]
      );

      const hasHold = holdRes.rows.length > 0;
      const itemStatus = hasHold ? 'BLOCKED' : 'PENDING';
      const holdId = hasHold ? holdRes.rows[0].id : null;

      await client.query(
        `INSERT INTO app.destruction_item (
          id, company_id, branch_id, destruction_job_id, resource_type,
          resource_id, data_class, retention_until, legal_hold_id, status
        ) VALUES ($1, $2, $3, $4, 'file_object', $5, $6, $7, $8, $9)`,
        [
          crypto.randomUUID(),
          companyId,
          branchId,
          jobId,
          target.id,
          target.data_class,
          target.retention_until,
          holdId,
          itemStatus,
        ]
      );
    }

    return {
      destruction_job: jobRes.rows[0],
    };
  },
});
