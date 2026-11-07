import { z } from 'zod';
import crypto from 'node:crypto';
import { defineRoute } from '@/server/http/defineRoute';
import { HttpError } from '@/server/http/errors';
import { storeImportOriginal, StoredImport } from '@/server/import/storeOriginal';

const CreateImportSchema = z.object({
  target_type: z.string().min(1),
  source_system: z.string().min(1).max(50),
  file_name: z.string().min(1),
  mime: z.string().min(1),
  content_base64: z.string().min(1),
});

export const POST = defineRoute({
  method: 'POST',
  action: 'create',
  resourceType: 'import_job',
  schema: CreateImportSchema,
  successStatus: 201,
  beforeTx: storeImportOriginal,
  handler: async (ctx) => {
    const { client, companyId, memberId, input, idempotencyKey } = ctx;
    const { bucket, objectKey, sizeBytes, sha256, parsed } = ctx.pre as StoredImport;
    const jobId = crypto.randomUUID();

    const fileResult = await client.query<{ id: string }>(
      `INSERT INTO app.file_object AS existing (
         id, company_id, bucket, object_key, original_name,
         mime_type, size_bytes, sha256, status, created_by, updated_by
       ) VALUES (
         $1, $2, $3, $4, $5, $6, $7, $8, 'AVAILABLE', $9, $9
       ) ON CONFLICT (company_id, bucket, object_key) DO UPDATE
         SET updated_by = EXCLUDED.updated_by
         WHERE existing.status = 'AVAILABLE' AND existing.sha256 = EXCLUDED.sha256
           AND existing.size_bytes = EXCLUDED.size_bytes
       RETURNING id`,
      [
        crypto.randomUUID(),
        companyId,
        bucket,
        objectKey,
        input.file_name,
        input.mime,
        sizeBytes,
        sha256,
        memberId,
      ]
    );
    if (!fileResult.rows.length) {
      throw new HttpError(409, 'FILE_UNAVAILABLE', '기존 원본 파일을 사용할 수 없습니다');
    }
    const fileObjectId = fileResult.rows[0].id;

    await client.query(
      `INSERT INTO app.import_job (
         id, company_id, source_system, target_type, file_object_id,
         idempotency_key, status, total_rows, valid_rows, failed_rows,
         created_by, updated_by
       ) VALUES (
         $1, $2, $3, $4, $5, $6, 'UPLOADED', $7, 0, 0, $8, $8
       )`,
      [
        jobId,
        companyId,
        input.source_system,
        input.target_type,
        fileObjectId,
        idempotencyKey,
        parsed.rows.length,
        memberId,
      ]
    );

    // 500행씩 묶음 INSERT
    for (let i = 0; i < parsed.rows.length; i += 500) {
      const chunk = parsed.rows.slice(i, i + 500);
      const values: any[] = [];
      const valueClauses: string[] = [];

      chunk.forEach((row, idx) => {
        const rowNo = i + idx + 1;
        const offset = idx * 6;
        valueClauses.push(
          `($${offset + 1}, $${offset + 2}, $${offset + 3}, $${offset + 4}, null, $${offset + 5}::jsonb, 'PENDING', $${offset + 6}, $${offset + 6})`
        );
        values.push(
          crypto.randomUUID(),
          companyId,
          jobId,
          rowNo,
          JSON.stringify(row),
          memberId
        );
      });

      await client.query(
        `INSERT INTO app.import_row (
           id, company_id, import_job_id, row_no, source_key, raw_data, status, created_by, updated_by
         ) VALUES ${valueClauses.join(', ')}`,
        values
      );
    }

    return {
      job_id: jobId,
      columns: parsed.columns,
      total_rows: parsed.rows.length,
    };
  },
});
