import { z } from 'zod';
import crypto from 'node:crypto';
import { defineRoute } from '@/server/http/defineRoute';
import { HttpError } from '@/server/http/errors';
import { getTarget } from '@/server/import/targets/registry';

const MappingItemSchema = z.object({
  source_column: z.string().min(1),
  target_field: z.string().min(1),
  transform: z
    .object({
      trim: z.boolean().optional(),
      upper: z.boolean().optional(),
      remove_hyphen: z.boolean().optional(),
    })
    .optional(),
});

const PutMappingSchema = z
  .object({
    preset_id: z.string().uuid().optional(),
    mappings: z.array(MappingItemSchema).optional(),
  })
  .refine(
    (data) => {
      const hasPreset = !!data.preset_id;
      const hasMappings = !!data.mappings && data.mappings.length > 0;
      return (hasPreset && !hasMappings) || (!hasPreset && hasMappings);
    },
    { message: 'preset_id 또는 mappings 중 정확히 하나만 지정해야 합니다' }
  );

export const PUT = defineRoute({
  method: 'PUT',
  action: 'update',
  resourceType: 'import_job',
  schema: PutMappingSchema,
  successStatus: 200,
  handler: async (ctx) => {
    const { client, companyId, memberId, input, params } = ctx;
    const jobId = params?.id;

    const jobRes = await client.query(
      `SELECT * FROM app.import_job WHERE company_id = $1 AND id = $2`,
      [companyId, jobId]
    );
    if (jobRes.rowCount === 0) {
      throw new HttpError(404, 'NOT_FOUND', '가져오기 작업을 찾을 수 없습니다');
    }
    const job = jobRes.rows[0];
    if (!['UPLOADED', 'PREVIEW_READY', 'FAILED'].includes(job.status)) {
      throw new HttpError(409, 'INVALID_STATE', '매핑을 수정할 수 없는 상태입니다');
    }

    const target = getTarget(job.target_type);
    let effectiveMappings: Array<{
      source_column: string;
      target_field: string;
      transform?: { trim?: boolean; upper?: boolean; remove_hyphen?: boolean };
    }>;

    if (input.preset_id) {
      const pRes = await client.query(
        `SELECT * FROM app.import_preset WHERE company_id = $1 AND id = $2 AND target_type = $3`,
        [companyId, input.preset_id, job.target_type]
      );
      if (pRes.rowCount === 0) {
        throw new HttpError(404, 'PRESET_NOT_FOUND', '프리셋을 찾을 수 없습니다');
      }
      effectiveMappings = pRes.rows[0].mapping_template;
    } else {
      effectiveMappings = input.mappings!;
    }

    for (const m of effectiveMappings) {
      if (!target.fields[m.target_field]) {
        throw new HttpError(
          400,
          'INVALID_TARGET_FIELD',
          `유효하지 않은 대상 필드입니다: ${m.target_field}`
        );
      }
    }

    for (const [fKey, fDef] of Object.entries(target.fields)) {
      if (fDef.required) {
        const found = effectiveMappings.some((m) => m.target_field === fKey);
        if (!found) {
          throw new HttpError(
            400,
            'MAPPING_INCOMPLETE',
            `필수 필드가 누락되었습니다: ${fKey}`
          );
        }
      }
    }

    await client.query(
      `DELETE FROM app.import_mapping WHERE company_id = $1 AND import_job_id = $2`,
      [companyId, jobId]
    );

    for (const m of effectiveMappings) {
      await client.query(
        `INSERT INTO app.import_mapping (
           id, company_id, import_job_id, source_column, target_field,
           transform, created_by, updated_by
         ) VALUES (
           $1, $2, $3, $4, $5, $6::jsonb, $7, $7
         )`,
        [
          crypto.randomUUID(),
          companyId,
          jobId,
          m.source_column,
          m.target_field,
          JSON.stringify(m.transform || {}),
          memberId,
        ]
      );
    }

    const updateRes = await client.query(
      `UPDATE app.import_job
       SET status = 'MAPPED',
           preset_id = $1,
           updated_at = clock_timestamp(),
           updated_by = $2
       WHERE company_id = $3 AND id = $4 AND status IN ('UPLOADED', 'PREVIEW_READY', 'FAILED')
       RETURNING id, status`,
      [input.preset_id || null, memberId, companyId, jobId]
    );

    if (updateRes.rowCount === 0) {
      throw new HttpError(409, 'INVALID_STATE', '상태 전이에 실패했습니다');
    }

    return {
      success: true,
      status: 'MAPPED',
      mappings: effectiveMappings,
    };
  },
});
