import type { PoolClient } from 'pg';
import { HttpError } from '@/server/http/errors';
import { judgeInspection, type ItemSummary } from './judge';

export interface ExecuteInspectionInput {
  spec_id: string;
  samples: Array<Record<string, number | string>>;
  notes?: string;
}

export interface ExecuteInspectionResult {
  id: string;
  document_no: string;
  status: 'PASSED' | 'FAILED';
  defect_count: number;
  sample_size: number;
  accept_number: number;
  item_summary: ItemSummary[];
}

export async function executeInspection(
  client: PoolClient,
  companyId: string,
  memberId: string,
  inspectionId: string,
  input: ExecuteInspectionInput
): Promise<ExecuteInspectionResult> {
  const inspectionRes = await client.query(
    `SELECT id, company_id, document_no, quality_spec_id, lot_id, status, row_version
     FROM app.quality_inspection
     WHERE id = $1 AND company_id = $2
     FOR UPDATE`,
    [inspectionId, companyId]
  );

  if (inspectionRes.rows.length === 0) {
    throw new HttpError(404, 'NOT_FOUND', '품질 검사를 찾을 수 없습니다');
  }

  const inspection = inspectionRes.rows[0];
  if (inspection.status !== 'PLANNED' && inspection.status !== 'IN_PROGRESS') {
    throw new HttpError(409, 'ALREADY_INSPECTED', '이미 검사 완료되었거나 진행할 수 없는 상태입니다');
  }

  if (inspection.quality_spec_id !== input.spec_id) {
    throw new HttpError(400, 'SPEC_MISMATCH', '검사 기준서가 일치하지 않습니다');
  }

  const specRes = await client.query(
    `SELECT id, sampling_plan, valid_to::text as valid_to
     FROM app.quality_spec
     WHERE id = $1 AND company_id = $2`,
    [input.spec_id, companyId]
  );

  if (specRes.rows.length === 0) {
    throw new HttpError(400, 'SPEC_MISMATCH', '기준서를 찾을 수 없습니다');
  }

  const spec = specRes.rows[0];
  if (spec.valid_to) {
    const kstToday = new Intl.DateTimeFormat('en-CA', { timeZone: 'Asia/Seoul' }).format(new Date());
    if (spec.valid_to < kstToday) {
      throw new HttpError(409, 'SPEC_EXPIRED', '만료된 검사 기준서입니다');
    }
  }

  const itemsRes = await client.query(
    `SELECT id, sequence_no, characteristic, lower_limit, upper_limit
     FROM app.quality_spec_item
     WHERE quality_spec_id = $1 AND company_id = $2
     ORDER BY sequence_no ASC`,
    [input.spec_id, companyId]
  );

  const judgment = judgeInspection(itemsRes.rows, spec.sampling_plan, input.samples);

  for (const itemResult of judgment.item_results) {
    await client.query(
      `INSERT INTO app.quality_result (
         company_id, inspection_id, spec_item_id, measured_value, text_value, passed
       ) VALUES ($1, $2, $3, $4, $5, $6)`,
      [
        companyId,
        inspection.id,
        itemResult.spec_item_id,
        itemResult.measured_value,
        itemResult.text_value,
        itemResult.passed,
      ]
    );
  }

  await client.query(
    `UPDATE app.quality_inspection
     SET
       status = $1,
       defect_count = $2,
       notes = $3,
       inspected_at = clock_timestamp(),
       inspected_by = $4,
       row_version = row_version + 1,
       updated_at = clock_timestamp()
     WHERE id = $5 AND company_id = $6`,
    [judgment.status, judgment.defect_count, input.notes ?? null, memberId, inspection.id, companyId]
  );

  if (judgment.status === 'FAILED' && inspection.lot_id) {
    const reason = `품질검사 ${inspection.document_no} 불합격`;
    await client.query(
      `INSERT INTO app.quality_hold (
         company_id, lot_id, reason, placed_at
       ) VALUES ($1, $2, $3, clock_timestamp())`,
      [companyId, inspection.lot_id, reason]
    );

    await client.query(
      `UPDATE app.inventory_lot
       SET status = 'HOLD', updated_at = clock_timestamp(), row_version = row_version + 1
       WHERE id = $1 AND company_id = $2 AND status = 'AVAILABLE'`,
      [inspection.lot_id, companyId]
    );
  }

  return {
    id: inspection.id,
    document_no: inspection.document_no,
    status: judgment.status,
    defect_count: judgment.defect_count,
    sample_size: judgment.sample_size,
    accept_number: judgment.accept_number,
    item_summary: judgment.item_summary,
  };
}
