import { uploadLocalFile } from '@/server/files/uploadService';
import { formatErrorResponse, HttpError } from '@/server/http/errors';
import { z } from 'zod';
import { verifyAccessToken } from '@/server/auth/verifyAccessToken';
import { getPool } from '@/server/db/pool';
import { withRequest } from '@/server/db/withRequest';
import { getObjectStore } from '@/server/storage/objectStore';
import { MAX_FILE_SIZE_BYTES } from '@/server/files/types';
import { sha256Buffer } from '@/server/files/validator';

async function uploadR2(req: Request, token: string) {
  // 기존 무인증 로컬 엔드포인트의 404 계약은 유지한다.
  const authorization = req.headers.get('authorization');
  if (!authorization?.startsWith('Bearer ')) throw new HttpError(404, 'NOT_FOUND', '업로드 세션을 찾을 수 없습니다');
  let actor;
  try { actor = await verifyAccessToken(authorization.slice(7).trim()); }
  catch { throw new HttpError(401, 'UNAUTHORIZED', '인증이 필요합니다'); }
  if (!z.string().regex(/^[A-Za-z0-9_-]{43}$/).safeParse(token).success) {
    throw new HttpError(404, 'NOT_FOUND', '업로드 세션을 찾을 수 없습니다');
  }
  if (!z.string().trim().min(1).max(128).safeParse(req.headers.get('idempotency-key')).success) {
    throw new HttpError(400, 'IDEMPOTENCY_KEY_REQUIRED', '작업 키가 필요합니다');
  }
  if (new URL(req.url).search) throw new HttpError(400, 'VALIDATION_ERROR', '입력값을 확인하세요');
  const hash = sha256Buffer(token);
  const contexts = await getPool().query('SELECT company_id,branch_id,user_id,file_object_id FROM app.resolve_file_upload_context($1)', [hash]);
  if (contexts.rows.length !== 1) throw new HttpError(404, 'NOT_FOUND', '업로드 세션을 찾을 수 없습니다');
  const scope = contexts.rows[0];
  if (req.headers.has('x-company-id') && req.headers.get('x-company-id') !== scope.company_id ||
      req.headers.has('x-branch-id') && req.headers.get('x-branch-id') !== scope.branch_id) {
    throw new HttpError(403, 'FORBIDDEN', '업로드 범위를 확인하세요');
  }
  return withRequest({ user_id: actor.id, companyId: scope.company_id, branchId: scope.branch_id }, async client => {
    const owner = await client.query(`SELECT m.id FROM app.member m JOIN app.membership ms
      ON ms.company_id=m.company_id AND ms.member_id=m.id JOIN app.company c ON c.id=m.company_id
      WHERE m.id=current_setting('app.actor_id')::uuid AND m.id=$1 AND c.status='ACTIVE'
        AND m.cancelled_at IS NULL AND m.status='ACTIVE' AND ms.cancelled_at IS NULL
        AND ms.status='ACTIVE' AND ms.valid_from<=CURRENT_DATE AND (ms.valid_to IS NULL OR ms.valid_to>=CURRENT_DATE)`, [scope.user_id]);
    if (!owner.rows.length) throw new HttpError(403, 'FORBIDDEN', '업로드 권한이 없습니다');
    const claimed = await client.query(`UPDATE app.file_upload_session s SET completed_at=clock_timestamp()
      FROM app.file_object f WHERE s.upload_token_hash=$1 AND s.file_object_id=$2 AND s.company_id=$3
        AND s.completed_at IS NULL AND s.expires_at>clock_timestamp() AND s.cancelled_at IS NULL
        AND f.id=s.file_object_id AND f.company_id=s.company_id AND f.status='PENDING_UPLOAD'
        AND f.cancelled_at IS NULL
      RETURNING s.expected_size_bytes,s.expected_sha256,f.object_key,f.mime_type,f.bucket`,
    [hash, scope.file_object_id, scope.company_id]);
    if (!claimed.rows.length) {
      const session = await client.query(`SELECT completed_at,expires_at<=clock_timestamp() AS expired
        FROM app.file_upload_session WHERE upload_token_hash=$1 AND file_object_id=$2`, [hash, scope.file_object_id]);
      if (!session.rows.length) throw new HttpError(404, 'NOT_FOUND', '업로드 세션을 찾을 수 없습니다');
      if (!session.rows[0].completed_at && session.rows[0].expired) throw new HttpError(410, 'EXPIRED', '업로드 세션이 만료되었습니다');
      throw new HttpError(409, 'ALREADY_UPLOADED', '이미 사용한 업로드 세션입니다');
    }
    const file = claimed.rows[0];
    const expected = Number(file.expected_size_bytes);
    if (!Number.isSafeInteger(expected) || expected <= 0 || expected > MAX_FILE_SIZE_BYTES || !Buffer.isBuffer(file.expected_sha256)) {
      throw new HttpError(409, 'INVALID_UPLOAD_METADATA', '업로드 정보를 확인할 수 없습니다');
    }
    const reader = req.body?.getReader();
    const chunks: Uint8Array[] = [];
    let size = 0;
    try {
      if (reader) for (;;) {
        const part = await reader.read();
        if (part.done) break;
        size += part.value.byteLength;
        if (size > expected) { await reader.cancel(); throw new HttpError(400, 'SIZE_MISMATCH', '파일 크기가 일치하지 않습니다'); }
        chunks.push(part.value);
      }
    } finally { reader?.releaseLock(); }
    if (size !== expected) throw new HttpError(400, 'SIZE_MISMATCH', '파일 크기가 일치하지 않습니다');
    const body = Buffer.concat(chunks, size);
    if (!sha256Buffer(body).equals(file.expected_sha256)) throw new HttpError(400, 'CHECKSUM_MISMATCH', '파일 체크섬이 일치하지 않습니다');
    req.signal.throwIfAborted();
    const store = getObjectStore();
    if (store.bucket !== file.bucket) throw new HttpError(503, 'STORAGE_UNAVAILABLE', '저장소 설정을 확인할 수 없습니다');
    // 기존 R2 어댑터의 SigV4 + 공용 safeFetch 허용 호스트/메타 감사 경계를 재사용한다.
    await store.put(file.object_key, body, file.mime_type);
    return { success: true, size_bytes: size };
  });
}

export async function PUT(
  req: Request,
  { params }: { params: Promise<{ token: string }> }
): Promise<Response> {
  try {
    const { token } = await params;
    const result = process.env.OBJECT_STORE === 'r2' ? await uploadR2(req, token) : await uploadLocalFile(req, token);
    return Response.json(result, { headers: { 'Cache-Control': 'no-store', 'X-Robots-Tag': 'noindex' } });
  } catch (error) {
    if ((error as { code?: string })?.code === '42501') return formatErrorResponse(403, 'FORBIDDEN', '업로드 권한이 없습니다');
    if (error instanceof HttpError) {
      return formatErrorResponse(error.status, error.code, '업로드 요청을 처리할 수 없습니다');
    }
    console.error('[files/upload] failed');
    return formatErrorResponse(500, 'INTERNAL_SERVER_ERROR', '업로드 처리 중 오류가 발생했습니다');
  }
}
