import { HttpError } from '../http/errors';

export const MAX_FILE_SIZE_BYTES = 10 * 1024 * 1024; // 10MB

export function validateMagicBytes(buffer: Buffer): { mime: string; ext: string } {
  if (buffer.length < 4) {
    throw new HttpError(400, 'FILE_CORRUPTED', '파일 크기가 너무 작거나 손상되었습니다');
  }

  // PNG: 89 50 4E 47 0D 0A 1A 0A
  if (
    buffer.length >= 8 &&
    buffer[0] === 0x89 &&
    buffer[1] === 0x50 &&
    buffer[2] === 0x4e &&
    buffer[3] === 0x47 &&
    buffer[4] === 0x0d &&
    buffer[5] === 0x0a &&
    buffer[6] === 0x1a &&
    buffer[7] === 0x0a
  ) {
    return { mime: 'image/png', ext: 'png' };
  }

  // JPEG: FF D8 FF
  if (buffer[0] === 0xff && buffer[1] === 0xd8 && buffer[2] === 0xff) {
    return { mime: 'image/jpeg', ext: 'jpg' };
  }

  // WebP: RIFF .... WEBP
  if (
    buffer.length >= 12 &&
    buffer.toString('ascii', 0, 4) === 'RIFF' &&
    buffer.toString('ascii', 8, 12) === 'WEBP'
  ) {
    return { mime: 'image/webp', ext: 'webp' };
  }

  // PDF: %PDF-
  if (buffer.toString('ascii', 0, 4) === '%PDF') {
    return { mime: 'application/pdf', ext: 'pdf' };
  }

  throw new HttpError(400, 'UNSUPPORTED_FILE_FORMAT', '지원하지 않거나 변조된 파일 형식입니다');
}

export function sanitizeMetadataAndPreprocess(buffer: Buffer): Buffer {
  if (buffer.length > MAX_FILE_SIZE_BYTES) {
    throw new HttpError(400, 'FILE_TOO_LARGE', '파일 크기가 10MB를 초과했습니다');
  }

  // 메타데이터 정화: JPEG EXIF 세그먼트(APP1 0xFFE1) 제거
  if (buffer[0] === 0xff && buffer[1] === 0xd8) {
    const chunks: Buffer[] = [buffer.subarray(0, 2)];
    let offset = 2;
    while (offset < buffer.length - 1) {
      if (buffer[offset] !== 0xff) break;
      const marker = buffer[offset + 1];
      if (marker === 0xd9) {
        chunks.push(buffer.subarray(offset, offset + 2));
        break;
      }
      if (marker === 0xda) {
        chunks.push(buffer.subarray(offset));
        break;
      }
      const len = buffer.readUInt16BE(offset + 2);
      if (marker !== 0xe1) {
        chunks.push(buffer.subarray(offset, offset + 2 + len));
      }
      offset += 2 + len;
    }
    return Buffer.concat(chunks);
  }

  return buffer;
}

export function detectSensitivePii(text: string): boolean {
  // 주민번호: 6자리-7자리
  const rrnRegex = /\b\d{6}[-\s]?[1-4]\d{6}\b/;
  // 카드번호: 4자리-4자리-4자리-4자리
  const cardRegex = /\b\d{4}[-\s]?\d{4}[-\s]?\d{4}[-\s]?\d{4}\b/;
  // 계좌번호 패턴
  const accountRegex = /\b\d{3,6}[-\s]\d{2,6}[-\s]\d{3,6}\b/;

  return rrnRegex.test(text) || cardRegex.test(text) || accountRegex.test(text);
}

export function sanitizeExtractedFields(
  rawFields: Record<string, unknown>,
  selectedFields: string[]
): Record<string, string | null> {
  const allowedSet = new Set(selectedFields);
  const result: Record<string, string | null> = {};

  for (const field of selectedFields) {
    if (!allowedSet.has(field)) continue;
    const val = rawFields[field];
    if (typeof val === 'string') {
      if (detectSensitivePii(val)) {
        result[field] = '[민감정보 마스킹됨]';
      } else {
        result[field] = val.trim();
      }
    } else {
      result[field] = null;
    }
  }

  return result;
}
