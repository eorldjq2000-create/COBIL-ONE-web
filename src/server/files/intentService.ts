import crypto from 'node:crypto';
import type { PoolClient } from 'pg';
import { presignUrl } from '../storage/presign';
import { getObjectStore } from '../storage/objectStore';
import { UPLOAD_SESSION_TTL_SEC, UploadIntentInput } from './types';
import { generateObjectKey, sha256Buffer, validateUploadMetadata } from './validator';

export async function createUploadIntentSession(
  client: PoolClient,
  companyId: string,
  branchId: string | null | undefined,
  memberId: string,
  input: UploadIntentInput
) {
  validateUploadMetadata(input);

  const objectKey = generateObjectKey(companyId);
  const isR2 = process.env.OBJECT_STORE === 'r2';
  const bucket = getObjectStore().bucket;
  const fileId = crypto.randomUUID();
  const sessionId = crypto.randomUUID();
  const uploadToken = crypto.randomBytes(32).toString('base64url');
  const tokenHash = sha256Buffer(uploadToken);
  const expiresAt = new Date(Date.now() + UPLOAD_SESSION_TTL_SEC * 1000);
  const expectedSha256 = Buffer.from(input.sha256, 'hex');

  await client.query(
    `INSERT INTO app.file_object (
      id, company_id, branch_id, bucket, object_key, original_name,
      mime_type, size_bytes, sha256, status, created_by, updated_by
    ) VALUES ($1, $2, $3, $4, $5, $6, $7, $8, $9, 'PENDING_UPLOAD', $10, $10)`,
    [
      fileId,
      companyId,
      branchId,
      bucket,
      objectKey,
      input.original_name,
      input.mime_type,
      input.size_bytes,
      expectedSha256,
      memberId,
    ]
  );

  await client.query(
    `INSERT INTO app.file_upload_session (
      id, company_id, branch_id, file_object_id, upload_token_hash,
      expires_at, expected_size_bytes, expected_sha256, owner_type, owner_id, purpose,
      created_by, updated_by
    ) VALUES ($1, $2, $3, $4, $5, $6, $7, $8, $9, $10, $11, $12, $12)`,
    [
      sessionId,
      companyId,
      branchId,
      fileId,
      tokenHash,
      expiresAt,
      input.size_bytes,
      expectedSha256,
      input.owner_type,
      input.owner_id,
      input.purpose,
      memberId,
    ]
  );

  let uploadUrl: string;
  if (isR2) {
    uploadUrl = presignUrl({
      method: 'PUT',
      bucket,
      key: objectKey,
      expiresSec: UPLOAD_SESSION_TTL_SEC,
      accountId: process.env.R2_ACCOUNT_ID,
      accessKeyId: process.env.R2_ACCESS_KEY_ID || '',
      secretAccessKey: process.env.R2_SECRET_ACCESS_KEY || '',
    });
  } else {
    uploadUrl = `/api/v2/files/upload/${uploadToken}`;
  }

  return {
    file_id: fileId,
    upload_url: uploadUrl,
    upload_token: uploadToken,
    expires_at: expiresAt.toISOString(),
  };
}
