export const TRADE_DOC_STATUSES = [
  'UPLOADING',
  'UPLOADED',
  'EXTRACTING',
  'RETRYING',
  'EXTRACTED',
  'CONFIRMED',
  'FAILED',
  'VOID',
  'DELETING',
] as const;

export type TradeDocStatus = (typeof TRADE_DOC_STATUSES)[number];

export type TradeDocTypeInput = 'BL' | 'INVOICE' | 'PACKING' | 'AUTO';

export const TRADE_LEASE_MS = {
  upload: 90_000,
  extract: 90_000,
  advance: 60_000,
} as const;

export const TRADE_ERROR_STATUS: Record<string, number> = {
  INVALID_INPUT: 400,
  INVALID_JSON: 400,
  UNSUPPORTED_TYPE: 400,
  FILE_TOO_LARGE: 400,
  TOO_MANY_FILES: 400,
  INVALID_IDEMPOTENCY_KEY: 400,
  UNAUTHORIZED: 401,
  INSUFFICIENT_TOKENS: 402,
  FORBIDDEN: 403,
  DOC_NOT_FOUND: 404,
  SHIPMENT_NOT_FOUND: 404,
  LC_NOT_FOUND: 404,
  NOT_OPEN: 409,
  UPLOAD_MISSING: 409,
  UPLOAD_IN_PROGRESS: 409,
  IDEMPOTENCY_MISMATCH: 409,
  INVALID_STATUS: 409,
  ALREADY_EXTRACTED: 409,
  EXTRACT_IN_PROGRESS: 409,
  LEASE_LOST: 409,
  PAYLOAD_TOO_LARGE: 413,
  TYPE_MISMATCH: 422,
  PDF_CORRUPT: 422,
  PDF_ENCRYPTED: 422,
  PDF_UNSAFE: 422,
  TOO_MANY_PAGES: 422,
  IMAGE_CORRUPT: 422,
  IMAGE_TOO_LARGE: 422,
  HASH_MISMATCH: 422,
  SIZE_MISMATCH: 422,
  RATE_LIMITED: 429,
  STORE_ERROR: 502,
  TRADE_STORAGE_NOT_CONFIGURED: 503,
  UNKNOWN_FIELD: 400,
  VALUE_INVALID: 400,
  INVALID_LC: 400,
  PRESENTATION_DATE_INVALID: 400,
  REV_CONFLICT: 409,
  CONFIRM_BLOCKED: 409,
  INPUT_CHANGED: 409,
  NOT_CONFIRMED: 409,
  LC_EXISTS: 409,
  TRACKING_UNAVAILABLE: 502,
};

export const TRADE_ERROR_MESSAGES: Record<string, string> = {
  INVALID_INPUT: '입력값이 올바르지 않습니다.',
  INVALID_JSON: '유효한 JSON 본문이 필요합니다.',
  UNSUPPORTED_TYPE: '지원하지 않는 서류 또는 파일 형식입니다.',
  FILE_TOO_LARGE: '파일 크기가 제한을 초과했습니다.',
  TOO_MANY_FILES: '파일 개수가 제한을 초과했습니다.',
  INVALID_IDEMPOTENCY_KEY: '유효한 Idempotency-Key 헤더가 필요합니다.',
  UNAUTHORIZED: '인증이 필요합니다.',
  INSUFFICIENT_TOKENS: 'AI 코인 잔액이 부족합니다.',
  FORBIDDEN: '접근 권한이 없습니다.',
  DOC_NOT_FOUND: '서류를 찾을 수 없습니다.',
  SHIPMENT_NOT_FOUND: '출하 문서를 찾을 수 없습니다.',
  LC_NOT_FOUND: '신용장 문서를 찾을 수 없습니다.',
  NOT_OPEN: '무역 서류 기능이 아직 열려 있지 않습니다.',
  UPLOAD_MISSING: '업로드된 파일이 확인되지 않았습니다.',
  UPLOAD_IN_PROGRESS: '파일 업로드 검증이 진행 중입니다.',
  IDEMPOTENCY_MISMATCH: '동일한 Idempotency-Key에 다른 요청 본문이 전송되었습니다.',
  INVALID_STATUS: '서류가 처리 가능한 상태가 아닙니다.',
  ALREADY_EXTRACTED: '이미 추출이 완료된 서류입니다.',
  EXTRACT_IN_PROGRESS: '서류 추출이 진행 중입니다.',
  LEASE_LOST: '처리 임대 시간이 만료되었거나 다른 작업이 진행되었습니다.',
  PAYLOAD_TOO_LARGE: '요청 본문 크기가 제한을 초과했습니다.',
  TYPE_MISMATCH: '파일 실제 형식이 선언된 MIME과 일치하지 않습니다.',
  PDF_CORRUPT: '손상된 PDF 파일입니다.',
  PDF_ENCRYPTED: '암호화된 PDF 파일은 지원하지 않습니다.',
  PDF_UNSAFE: '보안상 안전하지 않은 PDF 파일입니다.',
  TOO_MANY_PAGES: 'PDF 페이지 수가 제한을 초과했습니다.',
  IMAGE_CORRUPT: '손상된 이미지 파일입니다.',
  IMAGE_TOO_LARGE: '이미지 해상도가 제한을 초과했습니다.',
  HASH_MISMATCH: '파일 해시(SHA-256)가 일치하지 않습니다.',
  SIZE_MISMATCH: '업로드된 파일 크기가 일치하지 않습니다.',
  RATE_LIMITED: '요청 속도 한도를 초과했습니다.',
  STORE_ERROR: '스토리지 처리 중 오류가 발생했습니다.',
  TRADE_STORAGE_NOT_CONFIGURED: '무역 서류 스토리지가 설정되지 않았습니다.',
  UNKNOWN_FIELD: '알 수 없는 칸입니다.',
  VALUE_INVALID: '칸 값이 올바르지 않습니다.',
  INVALID_LC: '신용장 입력값이 올바르지 않습니다.',
  PRESENTATION_DATE_INVALID: '제시일 형식이 올바르지 않습니다.',
  REV_CONFLICT: '다른 변경이 먼저 저장되었습니다. 새로 고친 뒤 다시 시도하세요.',
  CONFIRM_BLOCKED: '확정할 수 없는 칸이 남아 있습니다.',
  INPUT_CHANGED: '대조에 쓰인 서류가 바뀌었습니다. 다시 대조하세요.',
  NOT_CONFIRMED: '확정된 서류만 조회할 수 있습니다.',
  LC_EXISTS: '같은 번호의 신용장이 이미 있습니다.',
  TRACKING_UNAVAILABLE: '화물 진행 조회를 지금 사용할 수 없습니다.',
};

export class TradeDocError extends Error {
  readonly code: keyof typeof TRADE_ERROR_STATUS;
  readonly status: number;
  readonly retryAfterSec: number | null;
  readonly detail: Record<string, unknown> | null;

  constructor(
    code: keyof typeof TRADE_ERROR_STATUS,
    retryAfterSec: number | null = null,
    detail: Record<string, unknown> | null = null
  ) {
    const msg = TRADE_ERROR_MESSAGES[code] || '요청 처리 중 오류가 발생했습니다.';
    super(msg);
    this.name = 'TradeDocError';
    this.code = code;
    this.status = TRADE_ERROR_STATUS[code] || 500;
    this.retryAfterSec = retryAfterSec;
    this.detail = detail;
  }
}

export function tradeDocsCol(db: any, cc: string): any {
  return db.collection('Companies').doc(cc).collection('TradeDocuments');
}

export function tradeIdemCol(db: any, cc: string): any {
  return db.collection('Companies').doc(cc).collection('TradeIdempotency');
}

export function lettersOfCreditCol(db: any, cc: string): any {
  return db.collection('Companies').doc(cc).collection('LettersOfCredit');
}
