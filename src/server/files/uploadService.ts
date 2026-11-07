import { getPool } from '../db/pool';
import { withRequest } from '../db/withRequest';
import { HttpError } from '../http/errors';
import { getObjectStore } from '../storage/objectStore';
import { sha256Buffer } from './validator';

async function readUploadBody(req: Request, expected: number): Promise<Buffer> {
  const reader = req.body?.getReader();
  const chunks: Uint8Array[] = [];
  let size = 0;
  if (reader) {
    try {
      while (true) {
        const { done, value } = await reader.read();
        if (done) break;
        size += value.byteLength;
        if (size > expected) {
          await reader.cancel();
          throw new HttpError(400, 'SIZE_MISMATCH', '파일 크기가 일치하지 않습니다');
        }
        chunks.push(value);
      }
    } finally {
      reader.releaseLock();
    }
  }
  if (size !== expected) {
    throw new HttpError(400, 'SIZE_MISMATCH', '파일 크기가 일치하지 않습니다');
  }
  return Buffer.concat(chunks, size);
}

export async function uploadLocalFile(req: Request, token: string) {
  if (!/^[A-Za-z0-9_-]{43}$/.test(token)) {
    throw new HttpError(404, 'NOT_FOUND', '업로드 세션을 찾을 수 없습니다');
  }
  const hash = sha256Buffer(token);
  const contexts = await getPool().query('SELECT * FROM app.resolve_file_upload_context($1)', [hash]);
  if (contexts.rows.length !== 1) {
    throw new HttpError(404, 'NOT_FOUND', '업로드 세션을 찾을 수 없습니다');
  }
  const context = contexts.rows[0];
  return withRequest(
    { user_id: context.user_id, companyId: context.company_id, branchId: context.branch_id },
    async client => {
      // The claim stays locked until storage succeeds; any failure rolls it back.
      const claimed = await client.query(
        `UPDATE app.file_upload_session s SET completed_at = clock_timestamp()
         FROM app.file_object f
         WHERE s.upload_token_hash = $1 AND s.file_object_id = $2 AND s.company_id = $3
           AND s.completed_at IS NULL AND s.expires_at > clock_timestamp()
           AND f.id = s.file_object_id AND f.company_id = s.company_id AND f.status = 'PENDING_UPLOAD'
         RETURNING s.expected_size_bytes, f.object_key, f.mime_type`,
        [hash, context.file_object_id, context.company_id]);
      if (!claimed.rows.length) {
        const session = await client.query(
          `SELECT completed_at, expires_at <= clock_timestamp() AS expired
           FROM app.file_upload_session WHERE upload_token_hash = $1 AND file_object_id = $2`,
          [hash, context.file_object_id]);
        if (!session.rows.length) throw new HttpError(404, 'NOT_FOUND', '업로드 세션을 찾을 수 없습니다');
        if (!session.rows[0].completed_at && session.rows[0].expired) {
          throw new HttpError(410, 'EXPIRED', '만료된 업로드 토큰입니다');
        }
        throw new HttpError(409, 'ALREADY_UPLOADED', '사용할 수 없는 업로드 세션입니다');
      }
      const file = claimed.rows[0];
      const body = await readUploadBody(req, Number(file.expected_size_bytes));
      await getObjectStore().put(file.object_key, body, file.mime_type);
      return { success: true, size_bytes: body.length };
    }
  );
}
