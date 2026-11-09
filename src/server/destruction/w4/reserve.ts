import type { Client } from 'pg';
import { HttpError } from '../../http/errors';
import type { DestructionItemRow } from './types';

export interface ReservedTarget {
  item: DestructionItemRow;
  fileObject: {
    id: string;
    bucket: string;
    object_key: string;
    status: string;
  };
}

export async function reserveDestructionItems(
  client: Client,
  companyId: string,
  jobId: string
): Promise<{
  job: any;
  targets: ReservedTarget[];
  blockedCount: number;
}> {
  // 1. 법적보존 생성 및 파기 실행 직렬화 잠금
  await client.query(
    "SELECT pg_advisory_xact_lock(hashtextextended('legal_hold:' || $1::text, 0))",
    [companyId]
  );

  // 2. APPROVED -> EXECUTING 원자적 전이 (또는 이미 EXECUTING인 재시도 허용)
  const jobRes = await client.query(
    `UPDATE app.destruction_job
     SET status = 'EXECUTING', started_at = coalesce(started_at, clock_timestamp()), updated_at = clock_timestamp()
     WHERE company_id = $1 AND id = $2 AND status IN ('APPROVED', 'EXECUTING')
     RETURNING *`,
    [companyId, jobId]
  );

  if (jobRes.rows.length === 0) {
    const checkRes = await client.query(
      `SELECT id, status FROM app.destruction_job WHERE company_id = $1 AND id = $2`,
      [companyId, jobId]
    );
    if (checkRes.rows.length === 0) {
      throw new HttpError(404, 'NOT_FOUND', '파기 작업을 찾을 수 없습니다');
    }
    throw new HttpError(
      409,
      'CONFLICT',
      `승인(APPROVED) 상태인 작업만 실행할 수 있습니다 (현재: ${checkRes.rows[0].status})`
    );
  }

  // 3. 파기 대상 아이템 조회 및 잠금
  const itemsRes = await client.query<DestructionItemRow>(
    `SELECT * FROM app.destruction_item
     WHERE company_id = $1 AND destruction_job_id = $2
     FOR UPDATE`,
    [companyId, jobId]
  );

  const targets: ReservedTarget[] = [];
  let blockedCount = 0;

  for (const item of itemsRes.rows) {
    if (item.status === 'BLOCKED' || item.status === 'DESTROYED') {
      if (item.status === 'BLOCKED') blockedCount++;
      continue;
    }

    // file_object FOR UPDATE 잠금
    const fileRes = await client.query(
      `SELECT id, bucket, object_key, status
       FROM app.file_object
       WHERE company_id = $1 AND id = $2
       FOR UPDATE`,
      [companyId, item.resource_id]
    );

    if (fileRes.rows.length === 0) {
      // 파일 객체가 없으면 FAILED 마킹
      await client.query(
        `UPDATE app.destruction_item
         SET status = 'FAILED', updated_at = clock_timestamp()
         WHERE id = $1`,
        [item.id]
      );
      continue;
    }

    const file = fileRes.rows[0];

    // 법적보존(Legal Hold) 재확인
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
      // 파기 대상 객체는 PURGE_PENDING으로 잠가 새 참조 및 다운로드 차단
      if (file.status === 'AVAILABLE') {
        await client.query(
          `UPDATE app.file_object
           SET status = 'PURGE_PENDING', updated_at = clock_timestamp()
           WHERE id = $1`,
          [file.id]
        );
      }
      targets.push({ item, fileObject: file });
    }
  }

  return { job: jobRes.rows[0], targets, blockedCount };
}
