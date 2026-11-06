import { z } from 'zod';
import crypto from 'node:crypto';
import { defineRoute } from '@/server/http/defineRoute';
import { HttpError } from '@/server/http/errors';
import { parseTable } from '@/server/import/parse';
import { ParseError } from '@/server/import/errors';
import { getTarget } from '@/server/import/targets/registry';

const ERROR_MESSAGES: Readonly<Record<string, string>> = {
  FILE_TOO_LARGE: '파일 크기가 20MB를 초과했습니다',
  ENCODING_UNSUPPORTED: '파일 인코딩을 지원하지 않습니다',
  DUPLICATE_COLUMN: '중복된 열 이름이 있습니다',
  TOO_MANY_ROWS: '가져올 수 있는 행 수를 초과했습니다',
  UNSUPPORTED_MIME_TYPE: '지원하지 않는 파일 형식입니다',
};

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
  handler: async (ctx) => {
    const { client, companyId, memberId, input, idempotencyKey } = ctx;

    try {
      getTarget(input.target_type);
    } catch {
      throw new HttpError(400, 'INVALID_TARGET_TYPE', `지원하지 않는 대상입니다: ${input.target_type}`);
    }

    const bytes = Buffer.from(input.content_base64, 'base64');
    if (bytes.byteLength > 20 * 1024 * 1024) {
      throw new HttpError(413, 'FILE_TOO_LARGE', '파일 크기가 20MB를 초과했습니다');
    }

    let parsed: { columns: string[]; rows: Record<string, string>[] };
    try {
      parsed = await parseTable(bytes, input.mime as any);
    } catch (err: any) {
      if (err instanceof ParseError) {
        if (Object.hasOwn(ERROR_MESSAGES, err.code)) {
          throw new HttpError(
            err.code === 'FILE_TOO_LARGE' ? 413 : 400,
            err.code,
            ERROR_MESSAGES[err.code]
          );
        }
        throw new HttpError(500, 'INTERNAL', '처리 중 오류가 발생했습니다');
      }
      throw err;
    }

    const sha256Hex = crypto.createHash('sha256').update(bytes).digest('hex');
    const sha256Buffer = Buffer.from(sha256Hex, 'hex');
    const jobId = crypto.randomUUID();
    const fileObjectId = crypto.randomUUID();
    const objectKey = `imports/${jobId}/${sha256Hex}`;

    await client.query(
      `INSERT INTO app.file_object (
         id, company_id, bucket, object_key, original_name,
         mime_type, size_bytes, sha256, status, created_by, updated_by
       ) VALUES (
         $1, $2, 'pending-r2', $3, $4, $5, $6, $7, 'PENDING_UPLOAD', $8, $8
       )`,
      [
        fileObjectId,
        companyId,
        objectKey,
        input.file_name,
        input.mime,
        bytes.byteLength,
        sha256Buffer,
        memberId,
      ]
    );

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
