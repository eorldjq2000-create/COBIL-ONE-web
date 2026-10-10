import { inspectPdf } from './pdfInspect';

export const UPLOAD_LIMITS = {
  MAX_PDF_PAGES: 100,
  MAX_IMAGE_PIXELS: 60_000_000,
  PDF_EOF_LOOKBACK_BYTES: 1024,
  PDF_INSPECT_TIMEOUT_MS: 10000,
} as const;

export type UploadKind = 'pdf' | 'png' | 'jpeg';

export type UploadSafetyErrorCode =
  | 'TYPE_MISMATCH'
  | 'PDF_CORRUPT'
  | 'PDF_ENCRYPTED'
  | 'PDF_UNSAFE'
  | 'TOO_MANY_PAGES'
  | 'IMAGE_CORRUPT'
  | 'IMAGE_TOO_LARGE';

export type UploadSafetyResult =
  | { ok: true; kind: UploadKind; pageCount: number }
  | { ok: false; code: UploadSafetyErrorCode };

export interface CheckUploadSafetyParams {
  bytes: Uint8Array;
  declaredMime: string;
}

const PNG_SIGNATURE = [0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a];

function detectKind(bytes: Uint8Array): UploadKind | null {
  if (bytes.length >= 5 && bytes[0] === 0x25 && bytes[1] === 0x50 && bytes[2] === 0x44 && bytes[3] === 0x46 && bytes[4] === 0x2d) {
    return 'pdf';
  }
  if (bytes.length >= 8 && PNG_SIGNATURE.every((b, i) => bytes[i] === b)) {
    return 'png';
  }
  if (bytes.length >= 3 && bytes[0] === 0xff && bytes[1] === 0xd8 && bytes[2] === 0xff) {
    return 'jpeg';
  }
  return null;
}

function parsePngDimensions(bytes: Uint8Array): { width: number; height: number } | null {
  if (bytes.length < 24) return null;
  if (bytes[12] !== 0x49 || bytes[13] !== 0x48 || bytes[14] !== 0x44 || bytes[15] !== 0x52) {
    return null;
  }
  const view = new DataView(bytes.buffer, bytes.byteOffset, bytes.byteLength);
  const width = view.getUint32(16, false);
  const height = view.getUint32(20, false);
  return width === 0 || height === 0 ? null : { width, height };
}

function parseJpegDimensions(bytes: Uint8Array): { width: number; height: number } | null {
  if (bytes.length < 4) return null;
  let offset = 2;
  const view = new DataView(bytes.buffer, bytes.byteOffset, bytes.byteLength);

  while (offset < bytes.length) {
    while (offset < bytes.length && bytes[offset] === 0xff) offset++;
    if (offset >= bytes.length) break;

    const marker = bytes[offset++];
    if (marker === 0xd9 || marker === 0xda) break;
    if (marker >= 0xd0 && marker <= 0xd7) continue;

    if (offset + 2 > bytes.length) break;
    const length = view.getUint16(offset, false);
    if (length < 2 || offset + length > bytes.length) break;

    if (marker >= 0xc0 && marker <= 0xcf && marker !== 0xc4 && marker !== 0xc8 && marker !== 0xcc) {
      if (offset + 7 > bytes.length) break;
      const height = view.getUint16(offset + 3, false);
      const width = view.getUint16(offset + 5, false);
      return width === 0 || height === 0 ? null : { width, height };
    }
    offset += length;
  }
  return null;
}

export async function checkUploadSafety({
  bytes,
  declaredMime,
}: CheckUploadSafetyParams): Promise<UploadSafetyResult> {
  const actualKind = detectKind(bytes);
  if (!actualKind) return { ok: false, code: 'TYPE_MISMATCH' };

  const mimeMap: Record<UploadKind, string> = {
    pdf: 'application/pdf',
    png: 'image/png',
    jpeg: 'image/jpeg',
  };
  if (mimeMap[actualKind] !== declaredMime) return { ok: false, code: 'TYPE_MISMATCH' };

  if (actualKind === 'png' || actualKind === 'jpeg') {
    const buffer = Buffer.isBuffer(bytes) ? bytes : Buffer.from(bytes.buffer, bytes.byteOffset, bytes.byteLength);
    if (buffer.indexOf(Buffer.from('%PDF-')) !== -1) {
      return { ok: false, code: 'TYPE_MISMATCH' };
    }
    const dims = actualKind === 'png' ? parsePngDimensions(bytes) : parseJpegDimensions(bytes);
    if (!dims) return { ok: false, code: 'IMAGE_CORRUPT' };
    if (dims.width * dims.height > UPLOAD_LIMITS.MAX_IMAGE_PIXELS) {
      return { ok: false, code: 'IMAGE_TOO_LARGE' };
    }
    return { ok: true, kind: actualKind, pageCount: 1 };
  }

  const lookback = Math.min(bytes.length, UPLOAD_LIMITS.PDF_EOF_LOOKBACK_BYTES);
  const tail = bytes.subarray(bytes.length - lookback);
  const tailBuffer = Buffer.from(tail.buffer, tail.byteOffset, tail.byteLength);
  if (tailBuffer.indexOf(Buffer.from('%%EOF')) === -1) {
    return { ok: false, code: 'PDF_CORRUPT' };
  }

  const inspection = await inspectPdf(bytes, {
    timeoutMs: UPLOAD_LIMITS.PDF_INSPECT_TIMEOUT_MS,
  });

  if (!inspection.ok) return { ok: false, code: inspection.code };
  if (inspection.encrypted) return { ok: false, code: 'PDF_ENCRYPTED' };
  if (
    inspection.hasOpenAction ||
    inspection.hasJsActions ||
    inspection.pagesWithJs > 0 ||
    inspection.attachmentCount > 0
  ) {
    return { ok: false, code: 'PDF_UNSAFE' };
  }
  if (inspection.numPages > UPLOAD_LIMITS.MAX_PDF_PAGES) return { ok: false, code: 'TOO_MANY_PAGES' };
  if (inspection.numPages === 0) return { ok: false, code: 'PDF_CORRUPT' };

  return { ok: true, kind: 'pdf', pageCount: inspection.numPages };
}
