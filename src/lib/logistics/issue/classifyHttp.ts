import { normalizeTrackingNo } from '../waybill/waybill';

export interface ClassifyHttpInput {
  phase: 'sent' | 'not_sent';
  status?: number;
  bodyText?: string | null;
  parsedTrackingNo?: string | null;
  issueRef?: string | null;
  vendorErrorCode?: string | null;
  vendorErrorMessage?: string | null;
  raw?: unknown;
}

export type IssueResult =
  | { ok: true; trackingNumber: string; issueRef: string; raw?: unknown }
  | { ok: false; retryable: boolean; code: string; message: string }
  | { ok: 'unknown'; code?: string; message: string };

export function classifyHttp(input: ClassifyHttpInput): IssueResult {
  // 1. 전송 전 실패 (DNS 실패, 연결 거부)
  if (input.phase === 'not_sent') {
    return {
      ok: false,
      retryable: true,
      code: 'NETWORK',
      message: input.vendorErrorMessage || '전송 전 네트워크 연결 실패(연결 거부·DNS)',
    };
  }

  // 2. 전송 뒤 응답 없음 (타임아웃, 리셋, 전송 뒤 끊김)
  if (input.status === undefined) {
    return {
      ok: 'unknown',
      code: input.vendorErrorCode || 'TIMEOUT',
      message: input.vendorErrorMessage || '요청 전송 뒤 응답 수신 실패(타임아웃·연결 종료)',
    };
  }

  const status = input.status;

  // 3. 2xx 정상 응답군
  if (status >= 200 && status < 300) {
    if (!input.bodyText || input.bodyText.trim().length === 0) {
      return {
        ok: 'unknown',
        code: 'EMPTY_BODY',
        message: '업체 응답 본문이 비어 있습니다.',
      };
    }

    if (!input.parsedTrackingNo || input.parsedTrackingNo.trim().length === 0) {
      return {
        ok: 'unknown',
        code: 'MISSING_TRACKING_NO',
        message: '업체 응답에서 송장번호를 찾을 수 없습니다.',
      };
    }

    const normalized = normalizeTrackingNo(input.parsedTrackingNo);
    if (!normalized) {
      return {
        ok: 'unknown',
        code: 'VENDOR_NUMBER_INVALID',
        message: '업체 송장번호가 송장 규칙에 맞지 않습니다.',
      };
    }

    return {
      ok: true,
      trackingNumber: normalized,
      issueRef: input.issueRef || normalized,
      raw: input.raw,
    };
  }

  // 4. 401 서비스키 인증 오류
  if (status === 401) {
    return {
      ok: false,
      retryable: false,
      code: 'AUTH',
      message: input.vendorErrorMessage || '인증 실패(서비스 키 오류)',
    };
  }

  // 5. 429 속도 제한 (재시도 가능)
  if (status === 429) {
    return {
      ok: false,
      retryable: true,
      code: 'RATE_LIMITED',
      message: input.vendorErrorMessage || '요청 한도 초과(429)',
    };
  }

  // 6. 5xx 서버 오류 (결과 불명)
  if (status >= 500) {
    return {
      ok: 'unknown',
      code: input.vendorErrorCode || `HTTP_${status}`,
      message: input.vendorErrorMessage || `업체 서버 오류(${status})`,
    };
  }

  // 7. 400, 403, 404, 422 등 4xx 클라이언트 오류 (명확한 거부)
  if (status >= 400 && status < 500) {
    return {
      ok: false,
      retryable: false,
      code: input.vendorErrorCode || `HTTP_${status}`,
      message: input.vendorErrorMessage || `업체 요청 거부(${status})`,
    };
  }

  // 8. 기타 상태
  return {
    ok: 'unknown',
    code: input.vendorErrorCode || 'UNEXPECTED_STATUS',
    message: input.vendorErrorMessage || `예상치 못한 응답 상태코드(${status})`,
  };
}
