import crypto from 'node:crypto';
import { defineRoute } from '@/server/http/defineRoute';
import { HttpError } from '@/server/http/errors';
import { todayKst } from '@/server/time/kstDate';
import { nextDocumentNo } from '@/server/db/documentNo';

export const POST = defineRoute({
  method: 'POST',
  action: 'manage',
  resourceType: 'destruction_job',
  successStatus: 200,
  handler: async (ctx) => {
    const { client, companyId, branchId, params } = ctx;
    const jobId = params.id;

    // 1. 법적보존 생성과 직렬화 잠금
    await client.query(
      "SELECT pg_advisory_xact_lock(hashtextextended('legal_hold:' || $1::text, 0))",
      [companyId]
    );

    // 2. APPROVED -> EXECUTING 원자적 전이
    const execRes = await client.query(
      `UPDATE app.destruction_job
       SET status = 'EXECUTING', started_at = clock_timestamp(), updated_at = clock_timestamp()
       WHERE company_id = $1 AND id = $2 AND status = 'APPROVED'
       RETURNING *`,
      [companyId, jobId]
    );

    if (execRes.rows.length === 0) {
      const checkRes = await client.query(
        `SELECT id, status FROM app.destruction_job WHERE company_id = $1 AND id = $2`,
        [companyId, jobId]
      );
      if (checkRes.rows.length === 0) {
        throw new HttpError(404, 'NOT_FOUND', '파기 작업을 찾을 수 없습니다');
      }
      throw new HttpError(409, 'CONFLICT', `승인(APPROVED) 상태인 작업만 실행할 수 있습니다 (현재: ${checkRes.rows[0].status})`);
    }

    // 3. 파기 대상 아이템 조회 및 잠금
    const itemsRes = await client.query(
      `SELECT * FROM app.destruction_item
       WHERE company_id = $1 AND destruction_job_id = $2
       FOR UPDATE`,
      [companyId, jobId]
    );

    let destroyedCount = 0;
    let blockedCount = 0;

    for (const item of itemsRes.rows) {
      if (item.status === 'BLOCKED') {
        blockedCount++;
        continue;
      }

      if (item.status === 'PENDING') {
        // file_object FOR UPDATE 잠금
        await client.query(
          `SELECT id, status FROM app.file_object
           WHERE company_id = $1 AND id = $2
           FOR UPDATE`,
          [companyId, item.resource_id]
        );

        // hold 재확인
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
          [companyId, item.resource_id, item.data_class]
        );

        if (holdRes.rows.length > 0) {
          await client.query(
            `UPDATE app.destruction_item
             SET status = 'BLOCKED', legal_hold_id = $1, updated_at = clock_timestamp()
             WHERE id = $2`,
            [holdRes.rows[0].id, item.id]
          );
          blockedCount++;
        } else {
          await client.query(
            `UPDATE app.file_object
             SET status = 'PURGED', updated_at = clock_timestamp()
             WHERE id = $1`,
            [item.resource_id]
          );
          await client.query(
            `UPDATE app.destruction_item
             SET status = 'DESTROYED', updated_at = clock_timestamp()
             WHERE id = $1`,
            [item.id]
          );
          destroyedCount++;
        }
      }
    }

    // 4. 파기 인증서 발행 (DC)
    const today = todayKst();
    const certNo = await nextDocumentNo(client, 'DC', null, today);
    const certId = crypto.randomUUID();
    const summary = { destroyed: destroyedCount, blocked: blockedCount };

    const certRes = await client.query(
      `INSERT INTO app.destruction_certificate (
        id, company_id, branch_id, destruction_job_id, certificate_no, summary, issued_at
      ) VALUES ($1, $2, $3, $4, $5, $6, clock_timestamp())
      RETURNING *`,
      [certId, companyId, branchId, jobId, certNo, JSON.stringify(summary)]
    );

    // 5. EXECUTING -> COMPLETED 완료 전이
    const completeRes = await client.query(
      `UPDATE app.destruction_job
       SET status = 'COMPLETED', completed_at = clock_timestamp(), updated_at = clock_timestamp()
       WHERE id = $1 AND status = 'EXECUTING'
       RETURNING *`,
      [jobId]
    );

    return {
      destruction_job: completeRes.rows[0],
      certificate: certRes.rows[0],
    };
  },
});
