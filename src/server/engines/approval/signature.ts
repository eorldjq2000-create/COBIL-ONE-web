import type { PoolClient } from 'pg';
import { HttpError } from '../../http/errors';
import { getObjectStore } from '../../storage/objectStore';

const PNG_HEADER = Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]);

export interface SignatureContext {
  client: PoolClient;
  companyId: string;
  memberId: string;
}

export interface SignatureFileResult {
  id: string;
  sha256: Buffer;
  version: number;
}

export async function requireSignatureFile(
  ctx: SignatureContext,
  fileId: string,
): Promise<SignatureFileResult> {
  const rows = await ctx.client.query<{
    id: string;
    company_id: string;
    created_by: string | null;
    status: string;
    cancelled_at: Date | null;
    mime_type: string;
    size_bytes: string | number | bigint;
    sha256: Buffer | Uint8Array;
    object_key: string;
    row_version: string | number | bigint;
  }>(
    `SELECT id, company_id, created_by, status, cancelled_at, mime_type, size_bytes, sha256, object_key, row_version
     FROM app.file_object
     WHERE id = $1 AND company_id = $2
     FOR UPDATE`,
    [fileId, ctx.companyId],
  );

  if (!rows.rows.length) {
    throw new HttpError(404, 'SIGNATURE_FILE_NOT_FOUND', '서명 파일을 찾을 수 없습니다');
  }
  const file = rows.rows[0];

  if (file.created_by !== ctx.memberId) {
    throw new HttpError(403, 'SIGNATURE_FILE_FORBIDDEN', '본인이 업로드한 서명 파일만 사용할 수 있습니다');
  }

  if (file.status !== 'AVAILABLE' || file.cancelled_at !== null) {
    throw new HttpError(409, 'SIGNATURE_FILE_NOT_READY', '서명 파일이 준비되지 않았습니다');
  }

  if (file.mime_type !== 'image/png') {
    throw new HttpError(400, 'SIGNATURE_FILE_INVALID', '서명 파일은 PNG 형식이어야 합니다');
  }

  const store = getObjectStore();
  let data: Uint8Array;
  try {
    data = await store.get(file.object_key);
  } catch {
    throw new HttpError(400, 'SIGNATURE_FILE_INVALID', '서명 파일 데이터를 읽을 수 없습니다');
  }

  if (data.length < 8 || !Buffer.from(data.buffer, data.byteOffset, 8).equals(PNG_HEADER)) {
    throw new HttpError(400, 'SIGNATURE_FILE_INVALID', '유효한 PNG 서명 파일이 아닙니다');
  }

  if (BigInt(file.size_bytes) > BigInt(204800)) {
    throw new HttpError(400, 'SIGNATURE_FILE_TOO_LARGE', '서명 파일 크기는 200KB를 초과할 수 없습니다');
  }

  const links = await ctx.client.query<{
    owner_type: string;
    owner_id: string;
    purpose: string;
  }>(
    `SELECT owner_type, owner_id, purpose
     FROM app.file_link
     WHERE company_id = $1 AND file_object_id = $2`,
    [ctx.companyId, fileId],
  );

  if (
    links.rows.length !== 1 ||
    links.rows[0].owner_type !== 'approval_signature' ||
    links.rows[0].owner_id !== ctx.memberId ||
    links.rows[0].purpose !== 'signature'
  ) {
    throw new HttpError(403, 'SIGNATURE_FILE_FORBIDDEN', '서명 전용 파일만 사용할 수 있습니다');
  }

  const used = await ctx.client.query(
    `SELECT 1 FROM app.approval_action
     WHERE company_id = $1 AND signature_file_id = $2
     LIMIT 1`,
    [ctx.companyId, fileId],
  );

  if (used.rows.length > 0) {
    throw new HttpError(409, 'SIGNATURE_FILE_ALREADY_USED', '이미 사용된 서명 파일입니다');
  }

  return {
    id: file.id,
    sha256: Buffer.from(file.sha256),
    version: Number(file.row_version),
  };
}
