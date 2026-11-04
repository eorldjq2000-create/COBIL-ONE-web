const ALLOWED_MIME_TYPES = new Set([
  'image/jpeg',
  'image/png',
  'image/webp',
  'image/gif',
]);

const MAX_PHOTO_SIZE_BYTES = 10 * 1024 * 1024; // 10MB

export interface PhotoMetaValidationInput {
  size: number;
  type: string;
  name?: string;
}

export interface PhotoMetaValidationResult {
  valid: boolean;
  error?: string;
}

export function validatePhotoMeta(input: PhotoMetaValidationInput): PhotoMetaValidationResult {
  if (!input) {
    return { valid: false, error: '사진 정보가 없습니다.' };
  }

  if (typeof input.size !== 'number' || input.size <= 0) {
    return { valid: false, error: '유효하지 않은 파일 크기입니다.' };
  }

  if (input.size > MAX_PHOTO_SIZE_BYTES) {
    return { valid: false, error: '사진 크기는 10MB 이하여야 합니다.' };
  }

  const normalizedType = (input.type || '').toLowerCase().trim();
  if (!ALLOWED_MIME_TYPES.has(normalizedType)) {
    return { valid: false, error: '지원되지 않는 이미지 형식입니다. (JPEG, PNG, WEBP, GIF)' };
  }

  return { valid: true };
}
