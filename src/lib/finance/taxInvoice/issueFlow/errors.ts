// 발행 흐름 오류 코드 — 화면은 code 로만 문구를 고른다(서버 message 는 참고용)
export type TaxFlowCode =
  | 'PROVIDER_NOT_CONFIGURED'
  | 'IDEMPOTENCY_KEY_REQUIRED'
  | 'IDEMPOTENCY_KEY_REUSED'
  | 'REQUEST_IN_PROGRESS'
  | 'INVALID_INPUT'
  | 'INVOICE_NOT_FOUND'
  | 'BRANCH_FORBIDDEN'
  | 'ISSUE_TYPE_NOT_SUPPORTED'
  | 'SUPPLIER_PROFILE_MISSING'
  | 'SUPPLIER_BIZ_NO_INVALID'
  | 'BUYER_BIZ_NO_INVALID'
  | 'ILLEGAL_STATE'
  | 'ISSUE_WINDOW_EXPIRED'
  | 'WRITE_DATE_IN_FUTURE'
  | 'DUPLICATE_SUSPECTED'
  | 'INVOICE_BUILD_FAILED'
  | 'CANCEL_NOT_SUPPORTED'
  | 'CANCEL_AFTER_NTS'
  | 'PROVIDER_FAILED'
  | 'PROVIDER_RESULT_UNKNOWN'
  | 'RATE_LIMITED'
  | 'FORBIDDEN'
  | 'INSUFFICIENT_TOKENS';

const STATUS: Record<TaxFlowCode, number> = {
  PROVIDER_NOT_CONFIGURED: 503,
  IDEMPOTENCY_KEY_REQUIRED: 400,
  IDEMPOTENCY_KEY_REUSED: 422,
  REQUEST_IN_PROGRESS: 409,
  INVALID_INPUT: 400,
  INVOICE_NOT_FOUND: 404,
  BRANCH_FORBIDDEN: 403,
  ISSUE_TYPE_NOT_SUPPORTED: 400,
  SUPPLIER_PROFILE_MISSING: 400,
  SUPPLIER_BIZ_NO_INVALID: 400,
  BUYER_BIZ_NO_INVALID: 400,
  ILLEGAL_STATE: 409,
  ISSUE_WINDOW_EXPIRED: 409,
  WRITE_DATE_IN_FUTURE: 400,
  DUPLICATE_SUSPECTED: 409,
  INVOICE_BUILD_FAILED: 400,
  CANCEL_NOT_SUPPORTED: 501,
  CANCEL_AFTER_NTS: 409,
  PROVIDER_FAILED: 502,
  PROVIDER_RESULT_UNKNOWN: 202,
  RATE_LIMITED: 429,
  FORBIDDEN: 403,
  INSUFFICIENT_TOKENS: 409,
};

const MESSAGE: Record<TaxFlowCode, string> = {
  PROVIDER_NOT_CONFIGURED: '전자세금계산서 자동 발행이 연결되지 않았습니다. 홈택스에서 직접 발행한 뒤 대장에 기록해 주세요.',
  IDEMPOTENCY_KEY_REQUIRED: 'Idempotency-Key 헤더가 필요합니다.',
  IDEMPOTENCY_KEY_REUSED: '이미 다른 요청에 사용된 Idempotency-Key 입니다.',
  REQUEST_IN_PROGRESS: '같은 요청을 처리 중입니다. 잠시 후 상태를 새로고침해 주세요.',
  INVALID_INPUT: '입력값이 올바르지 않습니다.',
  INVOICE_NOT_FOUND: '세금계산서를 찾을 수 없습니다.',
  BRANCH_FORBIDDEN: '지점 권한이 없습니다.',
  ISSUE_TYPE_NOT_SUPPORTED: '매입(역발행) 세금계산서는 자동 발행을 지원하지 않습니다.',
  SUPPLIER_PROFILE_MISSING: '설정 > 회사 정보에서 상호·사업자번호·대표자·주소를 먼저 입력해 주세요.',
  SUPPLIER_BIZ_NO_INVALID: '회사 사업자등록번호가 올바르지 않습니다.',
  BUYER_BIZ_NO_INVALID: '공급받는자 사업자등록번호가 올바르지 않습니다.',
  ILLEGAL_STATE: '현재 상태에서는 할 수 없는 작업입니다.',
  ISSUE_WINDOW_EXPIRED: '발행 기한(확정신고 기한)이 지나 발행할 수 없습니다.',
  WRITE_DATE_IN_FUTURE: '작성일이 오늘 이후입니다.',
  DUPLICATE_SUSPECTED: '같은 거래처·작성일·공급가액으로 발행한 세금계산서가 있습니다.',
  INVOICE_BUILD_FAILED: '세금계산서 내용을 만들 수 없습니다.',
  CANCEL_NOT_SUPPORTED: '현재 공급자는 발행취소를 지원하지 않습니다.',
  CANCEL_AFTER_NTS: '국세청 전송이 끝난 세금계산서는 취소할 수 없습니다. 수정발행을 이용해 주세요.',
  PROVIDER_FAILED: '발행 서비스가 요청을 거부했습니다.',
  PROVIDER_RESULT_UNKNOWN: '발행 결과를 아직 확인하지 못했습니다. 잠시 후 상태를 새로고침해 주세요.',
  RATE_LIMITED: '요청이 너무 많습니다. 잠시 후 다시 시도해 주세요.',
  FORBIDDEN: '재무/회계 쓰기 권한이 없습니다. (권한: canWriteFinance)',
  INSUFFICIENT_TOKENS: 'AI 토큰 잔액이 부족합니다. 토큰을 충전하거나 발행 대장에 수동 기록하세요.',
};

export class TaxFlowError extends Error {
  readonly code: TaxFlowCode;
  readonly status: number;
  readonly detail?: Record<string, unknown>;

  constructor(code: TaxFlowCode, detail?: Record<string, unknown>) {
    super(MESSAGE[code]);
    this.name = 'TaxFlowError';
    this.code = code;
    this.status = STATUS[code];
    this.detail = detail;
  }
}

export function taxFlowBody(code: TaxFlowCode, detail?: Record<string, unknown>) {
  return { error: code, code, message: MESSAGE[code], ...(detail ? { detail } : {}) };
}

export function taxFlowStatus(code: TaxFlowCode): number {
  return STATUS[code];
}
