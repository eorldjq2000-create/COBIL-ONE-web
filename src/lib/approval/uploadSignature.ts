import { v2Fetch, type V2RequestInit } from '@/lib/v2/client';

export interface UploadSignatureOptions extends V2RequestInit {
  idempotencyKey?: string;
}

const MAX_SIGNATURE_BYTES = 204800; // 200KB

/**
 * Data URL에서 MIME 타입과 Uint8Array 바이트를 추출합니다.
 */
export function parseDataUrl(dataUrl: string): { mimeType: string; bytes: Uint8Array } {
  const match = /^data:([^;,]+);base64,([\s\S]+)$/.exec(dataUrl.trim());
  if (!match) {
    throw new Error('유효하지 않은 서명 데이터 형식입니다');
  }

  const mimeType = match[1].toLowerCase();
  const base64Str = match[2];

  let bytes: Uint8Array;
  if (typeof Buffer !== 'undefined') {
    bytes = new Uint8Array(Buffer.from(base64Str, 'base64'));
  } else {
    const binStr = atob(base64Str);
    bytes = new Uint8Array(binStr.length);
    for (let i = 0; i < binStr.length; i++) {
      bytes[i] = binStr.charCodeAt(i);
    }
  }

  return { mimeType, bytes };
}

/**
 * Uint8Array의 SHA-256 해시를 소문자 16진수 문자열로 계산합니다.
 */
export async function computeSha256(bytes: Uint8Array): Promise<string> {
  const digest = await globalThis.crypto.subtle.digest('SHA-256', bytes as unknown as BufferSource);
  return Array.from(new Uint8Array(digest))
    .map((b) => b.toString(16).padStart(2, '0'))
    .join('');
}

/**
 * PNG 서명 이미지를 v2 파일 저장소에 업로드하고 완료된 file_id를 반환합니다.
 */
export async function uploadSignaturePng(
  dataUrl: string,
  memberId: string,
  ctx?: UploadSignatureOptions
): Promise<string> {
  const { mimeType, bytes } = parseDataUrl(dataUrl);

  if (mimeType !== 'image/png') {
    throw new Error('서명 파일은 PNG 형식이어야 합니다');
  }

  if (bytes.byteLength === 0) {
    throw new Error('서명 파일이 비어 있습니다');
  }

  if (bytes.byteLength > MAX_SIGNATURE_BYTES) {
    throw new Error('서명 파일 크기는 200KB를 초과할 수 없습니다');
  }

  const sha256 = await computeSha256(bytes);

  // 1. upload-intent 등록
  const intentRes = await v2Fetch<{ file_id: string; upload_url: string }>(
    '/api/v2/files/upload-intent',
    {
      ...ctx,
      method: 'POST',
      body: JSON.stringify({
        original_name: 'signature.png',
        mime_type: 'image/png',
        size_bytes: bytes.byteLength,
        sha256,
        owner_type: 'approval_signature',
        owner_id: memberId,
        purpose: 'signature',
      }),
    }
  );

  // 2. 바이너리 업로드 (PUT)
  const targetUrl = intentRes.upload_url?.startsWith('/api/')
    ? intentRes.upload_url
    : `/api/v2/files/upload-stream?target=${encodeURIComponent(intentRes.upload_url || '')}`;

  await v2Fetch(targetUrl, {
    ...ctx,
    method: 'PUT',
    headers: {
      ...(ctx?.headers as Record<string, string>),
      'Content-Type': 'application/octet-stream',
    },
    body: bytes as unknown as BodyInit,
  });

  // 3. 업로드 완료 확인
  await v2Fetch(`/api/v2/files/${encodeURIComponent(intentRes.file_id)}/complete`, {
    ...ctx,
    method: 'POST',
    body: JSON.stringify({}),
  });

  return intentRes.file_id;
}

/**
 * 도장 이미지 URL을 HTML Canvas를 통해 PNG data URL로 변환합니다.
 */
export async function stampUrlToDataUrl(imageUrl: string): Promise<string> {
  if (imageUrl.startsWith('data:image/png;base64,')) {
    return imageUrl;
  }

  if (typeof window === 'undefined' || typeof document === 'undefined') {
    return imageUrl;
  }

  return new Promise((resolve, reject) => {
    const img = new Image();
    img.crossOrigin = 'anonymous';
    img.onload = () => {
      try {
        const canvas = document.createElement('canvas');
        canvas.width = img.naturalWidth || img.width || 120;
        canvas.height = img.naturalHeight || img.height || 120;
        const ctx = canvas.getContext('2d');
        if (!ctx) {
          reject(new Error('Canvas context를 생성할 수 없습니다'));
          return;
        }
        ctx.drawImage(img, 0, 0);
        resolve(canvas.toDataURL('image/png'));
      } catch (err) {
        reject(err);
      }
    };
    img.onerror = () => reject(new Error('도장 이미지를 로드할 수 없습니다'));
    img.src = imageUrl;
  });
}
