import { z } from 'zod';
import crypto from 'node:crypto';
import { defineRoute } from '@/server/http/defineRoute';
import { HttpError } from '@/server/http/errors';

const MappingTemplateItemSchema = z.object({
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

const CreatePresetSchema = z.object({
  product_code: z.string().min(1).max(50),
  target_type: z.string().min(1),
  mapping_template: z.array(MappingTemplateItemSchema).min(1),
  validation_rules: z.record(z.string(), z.any()).default({}),
});

export const POST = defineRoute({
  method: 'POST',
  action: 'create',
  resourceType: 'import_job',
  schema: CreatePresetSchema,
  successStatus: 201,
  handler: async (ctx) => {
    const { client, companyId, memberId, input } = ctx;

    const vRes = await client.query(
      `SELECT coalesce(max(version_no), 0) + 1 as next_version
       FROM app.import_preset
       WHERE company_id = $1 AND product_code = $2 AND target_type = $3`,
      [companyId, input.product_code, input.target_type]
    );
    const versionNo = Number(vRes.rows[0].next_version);
    const presetId = crypto.randomUUID();

    try {
      const insertRes = await client.query(
        `INSERT INTO app.import_preset (
           id, company_id, product_code, target_type, version_no,
           mapping_template, validation_rules, created_by, updated_by
         ) VALUES (
           $1, $2, $3, $4, $5, $6::jsonb, $7::jsonb, $8, $8
         ) RETURNING *`,
        [
          presetId,
          companyId,
          input.product_code,
          input.target_type,
          versionNo,
          JSON.stringify(input.mapping_template),
          JSON.stringify(input.validation_rules || {}),
          memberId,
        ]
      );
      return { preset: insertRes.rows[0] };
    } catch (err: any) {
      if (err.code === '23505') {
        throw new HttpError(409, 'VERSION_CONFLICT', '프리셋 버전 충돌이 발생했습니다');
      }
      throw err;
    }
  },
});

export const GET = defineRoute({
  method: 'GET',
  action: 'read',
  resourceType: 'import_job',
  successStatus: 200,
  handler: async (ctx) => {
    const { client, companyId } = ctx;
    const res = await client.query(
      `SELECT * FROM app.import_preset
       WHERE company_id = $1
       ORDER BY product_code ASC, target_type ASC, version_no DESC`,
      [companyId]
    );
    return { presets: res.rows };
  },
});
