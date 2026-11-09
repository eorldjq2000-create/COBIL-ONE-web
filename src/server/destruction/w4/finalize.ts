import crypto from 'node:crypto';
import type { Client } from 'pg';
import { todayKst } from '../../time/kstDate';
import { nextDocumentNo } from '../../db/documentNo';
import type { DestructionWorkerResult } from './types';

export async function finalizeDestructionJob(
  client: Client,
  companyId: string,
  branchId: string | null,
  jobId: string,
  workerResult: DestructionWorkerResult
): Promise<{
  destruction_job: any;
  certificate: any | null;
}> {
  const { destroyedCount, blockedCount, failedCount } = workerResult;

  // 1. 실제 객체 삭제 실패(403/500/timeout 등)가 발생한 경우: COMPLETED 불가 및 증명서 미발급
  if (failedCount > 0) {
    const updateRes = await client.query(
      `UPDATE app.destruction_job
       SET status = 'FAILED', updated_at = clock_timestamp()
       WHERE id = $1 AND company_id = $2
       RETURNING *`,
      [jobId, companyId]
    );

    return {
      destruction_job: updateRes.rows[0],
      certificate: null,
    };
  }

  // 2. 오류 없이 완료된 경우: 파기 증명서(DC) 발행 및 COMPLETED 전이
  // (법적 보류로 BLOCKED된 항목은 보존 근거로서 증명서 summary에 blocked 수량 기록)
  const today = todayKst();
  const certNo = await nextDocumentNo(client, 'DC', null, today);
  const certId = crypto.randomUUID();

  const safeSummary = {
    destroyed: destroyedCount,
    blocked: blockedCount,
  };

  const certRes = await client.query(
    `INSERT INTO app.destruction_certificate (
      id, company_id, branch_id, destruction_job_id, certificate_no, summary, issued_at
    ) VALUES ($1, $2, $3, $4, $5, $6, clock_timestamp())
    ON CONFLICT (company_id, destruction_job_id) DO UPDATE
      SET summary = EXCLUDED.summary
    RETURNING *`,
    [certId, companyId, branchId, jobId, certNo, JSON.stringify(safeSummary)]
  );

  const completeRes = await client.query(
    `UPDATE app.destruction_job
     SET status = 'COMPLETED', completed_at = clock_timestamp(), updated_at = clock_timestamp()
     WHERE id = $1 AND company_id = $2
     RETURNING *`,
    [jobId, companyId]
  );

  return {
    destruction_job: completeRes.rows[0],
    certificate: certRes.rows[0],
  };
}
