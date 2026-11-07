import crypto from 'node:crypto';
import type { PoolClient } from 'pg';
import { HttpError } from '../http/errors';
import { getObjectStore } from '../storage/objectStore';
import { sha256Buffer, sha256Hex } from './validator';

export async function completeFileUpload(
  client: PoolClient,
  companyId: string,
  memberId: string,
  fileId: string
) {
  const fileRes = await client.query(
    `SELECT f.*, s.id as session_id, s.expected_size_bytes, s.expected_sha256,
            s.owner_type, s.owner_id, s.purpose
     FROM app.file_object f
     JOIN app.file_upload_session s ON s.company_id = f.company_id AND s.file_object_id = f.id
     WHERE f.company_id = $1 AND f.id = $2
     ORDER BY s.created_at DESC
     LIMIT 1
     FOR UPDATE`,
    [companyId, fileId]
  );

  if (fileRes.rows.length === 0) {
    throw new HttpError(404, 'NOT_FOUND', '파일을 찾을 수 없습니다');
  }

  const f = fileRes.rows[0];
  if (f.status === 'AVAILABLE') {
    throw new HttpError(409, 'ALREADY_COMPLETED', '이미 완료된 파일입니다');
  }
  if (f.status !== 'PENDING_UPLOAD') {
    throw new HttpError(409, 'INVALID_STATUS', `완료할 수 없는 파일 상태입니다: ${f.status}`);
  }
  if (!f.owner_type || !f.owner_id || !f.purpose || !f.expected_sha256) {
    throw new HttpError(409, 'MISSING_UPLOAD_METADATA', '업로드 메타데이터가 누락되었습니다');
  }

  const store = getObjectStore();
  let data: Uint8Array;
  try {
    data = await store.get(f.object_key);
  } catch {
    throw new HttpError(409, 'STORAGE_OBJECT_NOT_FOUND', '저장소에서 파일을 찾을 수 없습니다');
  }

  const actualSize = BigInt(data.length);
  const actualSha256Buf = sha256Buffer(data);
  const expectedSize = BigInt(f.expected_size_bytes);

  if (actualSize !== expectedSize) {
    throw new HttpError(409, 'SIZE_MISMATCH', '파일 크기가 일치하지 않습니다');
  }

  if (!actualSha256Buf.equals(f.expected_sha256)) {
    throw new HttpError(409, 'CHECKSUM_MISMATCH', '파일 체크섬이 일치하지 않습니다');
  }

  await client.query(
    `UPDATE app.file_object
     SET status = 'AVAILABLE', size_bytes = $1, sha256 = $2, updated_by = $3, updated_at = clock_timestamp()
     WHERE id = $4`,
    [actualSize.toString(), actualSha256Buf, memberId, fileId]
  );

  await client.query(
    `UPDATE app.file_upload_session
     SET completed_at = clock_timestamp(), updated_by = $1, updated_at = clock_timestamp()
     WHERE id = $2`,
    [memberId, f.session_id]
  );

  await client.query(
      `INSERT INTO app.file_link (
        id, company_id, branch_id, file_object_id, owner_type, owner_id, purpose, created_by, updated_by
      ) VALUES ($1, $2, $3, $4, $5, $6, $7, $8, $8)
      ON CONFLICT (company_id, file_object_id, owner_type, owner_id, purpose) DO NOTHING`,
      [
        crypto.randomUUID(),
        companyId,
        f.branch_id,
        fileId,
        f.owner_type,
        f.owner_id,
        f.purpose,
        memberId,
      ]
  );

  return {
    success: true,
    file_id: fileId,
    status: 'AVAILABLE',
    size_bytes: Number(actualSize),
    sha256: sha256Hex(data),
  };
}
