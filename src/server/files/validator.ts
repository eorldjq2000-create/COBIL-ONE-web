import crypto from 'node:crypto';
import { HttpError } from '../http/errors';
import { assertSafeObjectKey } from '../storage/keys';
import { ALLOWED_MIME_TYPES, MAX_FILE_SIZE_BYTES, UploadIntentInput } from './types';

export function validateUploadMetadata(input: UploadIntentInput): void {
  const mime = (input.mime_type || '').toLowerCase().trim();
  if (!ALLOWED_MIME_TYPES.has(mime)) {
    throw new HttpError(400, 'INVALID_MIME_TYPE', `허용되지 않은 파일 형식입니다: ${mime}`);
  }

  if (!Number.isSafeInteger(input.size_bytes) || input.size_bytes <= 0) {
    throw new HttpError(400, 'INVALID_SIZE', '파일 크기는 0보다 커야 합니다');
  }

  if (input.size_bytes > MAX_FILE_SIZE_BYTES) {
    throw new HttpError(400, 'FILE_TOO_LARGE', `파일 크기가 최대 제한(50MB)을 초과했습니다`);
  }

  if (typeof input.sha256 !== 'string' || !/^[0-9a-f]{64}$/i.test(input.sha256)) {
    throw new HttpError(400, 'INVALID_SHA256', 'SHA-256 해시 형식이 올바르지 않습니다');
  }
}

export function generateObjectKey(companyId: string): string {
  const key = `${companyId}/${crypto.randomUUID()}`;
  assertSafeObjectKey(key);
  return key;
}

export function sha256Buffer(data: Uint8Array | Buffer | string): Buffer {
  return crypto.createHash('sha256').update(data).digest();
}

export function sha256Hex(data: Uint8Array | Buffer): string {
  return crypto.createHash('sha256').update(data).digest('hex');
}
