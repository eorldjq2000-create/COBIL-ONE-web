export interface ApiErrorInfo {
  status: number;
  message: string;
}

export const API_ERROR_CODES = {
  INVALID_API_KEY: { status: 401, message: '유효하지 않은 API 키입니다.' },
  API_KEY_REVOKED: { status: 401, message: '폐기된 API 키입니다.' },
  API_KEY_EXPIRED: { status: 401, message: '만료된 API 키입니다.' },
  INSUFFICIENT_SCOPE: { status: 403, message: 'API 키 권한(스코프)이 부족합니다.' },
  PLAN_REQUIRED: { status: 403, message: '유료 플랜 구독이 필요합니다.' },
  MODULE_NOT_SUBSCRIBED: { status: 403, message: '구독하지 않은 모듈입니다.' },
  NOT_FOUND: { status: 404, message: '요청한 엔터티 또는 리소스를 찾을 수 없습니다.' },
  INVALID_PARAM: { status: 400, message: '유효하지 않은 파라미터입니다.' },
  UNKNOWN_PARAM: { status: 400, message: '알 수 없는 파라미터입니다.' },
  INVALID_CURSOR: { status: 400, message: '유효하지 않은 커서입니다.' },
  INVALID_ID: { status: 400, message: '유효하지 않은 식별자입니다.' },
  RATE_LIMITED: { status: 429, message: '요청 한도를 초과했습니다. 잠시 후 다시 시도해주세요.' },
  DAILY_QUOTA_EXCEEDED: { status: 429, message: '일일 API 요청 한도를 초과했습니다.' },
  PUBLIC_API_DISABLED: { status: 503, message: '공개 API 서비스가 비활성화되어 있습니다.' },
  SERVICE_UNAVAILABLE: { status: 503, message: '서비스를 일시적으로 이용할 수 없습니다.' },
  INTERNAL_ERROR: { status: 500, message: '서버 내부 오류가 발생했습니다.' },
} as const;

export type ApiErrorCode = keyof typeof API_ERROR_CODES;

export function apiErrorResponse(code: ApiErrorCode, headers?: HeadersInit): Response {
  const err = API_ERROR_CODES[code];
  const responseHeaders = new Headers(headers);
  responseHeaders.set('Cache-Control', 'no-store');
  responseHeaders.set('Content-Type', 'application/json; charset=utf-8');

  return new Response(
    JSON.stringify({
      error: {
        code,
        message: err.message,
      },
    }),
    {
      status: err.status,
      headers: responseHeaders,
    }
  );
}
