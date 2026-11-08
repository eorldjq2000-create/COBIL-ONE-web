import { assertAllowedUrl } from './hosts';
import { maskPersonalInfo, maskString } from './mask';
import { recordOutboundAudit } from './audit';

export interface SafeFetchInit extends RequestInit {
  allowedKeys?: string[] | Set<string>;
  timeoutMs?: number;
}

function isBinaryBody(body: unknown): body is Uint8Array | ArrayBuffer | Buffer {
  if (!body) return false;
  return (
    body instanceof Uint8Array ||
    body instanceof ArrayBuffer ||
    (typeof Buffer !== 'undefined' && Buffer.isBuffer(body))
  );
}

/**
 * 전사 공용 안전 외부 송신 함수 (Safe Outbound Fetch)
 * 규격: 허용 호스트 검증 + 개인정보 자동 마스킹 + 송신 감사 기록
 */
export async function safeFetch(
  input: string | URL | Request,
  init?: SafeFetchInit
): Promise<Response> {
  const rawUrl =
    typeof input === 'string'
      ? input
      : input instanceof URL
        ? input.toString()
        : input.url;

  // 1. 허용 호스트 검증 (불허 시 예외 발생, 네트워크 0회)
  const targetUrl = assertAllowedUrl(rawUrl);

  const method = (init?.method || (typeof input === 'object' && 'method' in input ? input.method : 'GET')).toUpperCase();
  const rawBody = init?.body;

  let sanitizedBody: BodyInit | null | undefined = rawBody;
  let byteLength = 0;
  let maskedCount = 0;

  // 2. 본문 타입별 정화 및 마스킹
  if (rawBody) {
    if (isBinaryBody(rawBody)) {
      // 바이너리는 변형하지 않고 원문 전송 (R2 등)
      byteLength = rawBody.byteLength;
      sanitizedBody = rawBody;
    } else if (typeof rawBody === 'string') {
      try {
        const parsed = JSON.parse(rawBody);
        const maskedResult = maskPersonalInfo(parsed, init?.allowedKeys);
        sanitizedBody = JSON.stringify(maskedResult.masked);
        maskedCount = maskedResult.maskedCount;
        byteLength = typeof Buffer !== 'undefined' ? Buffer.byteLength(sanitizedBody, 'utf8') : sanitizedBody.length;
      } catch {
        // 일반 텍스트
        const maskedResult = maskString(rawBody);
        sanitizedBody = maskedResult.masked;
        maskedCount = maskedResult.maskedCount;
        byteLength = typeof Buffer !== 'undefined' ? Buffer.byteLength(sanitizedBody, 'utf8') : sanitizedBody.length;
      }
    }
  }

  // 3. 타임아웃 신호 결합
  let signal = init?.signal;
  if (!signal && init?.timeoutMs && init.timeoutMs > 0) {
    signal = AbortSignal.timeout(init.timeoutMs);
  } else if (signal && init?.timeoutMs && init.timeoutMs > 0) {
    const timeoutSignal = AbortSignal.timeout(init.timeoutMs);
    signal = (AbortSignal as any).any([signal, timeoutSignal]);
  }

  const fetchInit: RequestInit = {
    ...init,
    method,
    body: sanitizedBody,
    signal,
  };

  const startTime = Date.now();
  let status: number | undefined;

  try {
    const response = await globalThis.fetch(targetUrl.toString(), fetchInit);
    status = response.status;
    return response;
  } finally {
    // 4. 송신 감사 기록 (본문, 헤더 값 미포함)
    recordOutboundAudit({
      host: targetUrl.hostname,
      path: targetUrl.pathname,
      method,
      byteLength,
      maskedCount,
      status,
      durationMs: Date.now() - startTime,
    });
  }
}
