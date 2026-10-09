export const API_ERROR_CODES: Record<string, string> = {
  TARGET_IN_BATCH: '이 기관으로 이미 묶음에 들어 있는 사람이 있습니다',
  NEEDS_CORRECTION: '반송된 신고입니다 — 정정 묶음을 만드세요',
  FORM_NOT_AVAILABLE: '{연도} 서식이 아직 준비되지 않았습니다',
  TOO_MANY_LINES: '450명까지 한 번에 만들 수 있습니다 — 기간을 나누세요',
  TOO_MANY_CHANGES: '한 번에 바꿀 수 있는 줄은 480개까지입니다 — 나눠서 하세요',
  VERSION_CONFLICT: '다른 곳에서 바뀌었습니다',
  RRN_NOT_ALLOWED_HERE: '주민등록번호는 이 칸에 넣을 수 없습니다',
  INVALID_STATUS: '제출 완료된 묶음은 고칠 수 없습니다',
  NO_TARGETS: '신고 대상이 없습니다',
  DUPLICATE_TARGET: '중복된 대상이 포함되어 있습니다',
  MIXED_EVENT_YEAR: '연도가 다른 사건은 한 묶음에 담을 수 없습니다',
  INVALID_PERIOD: '신고 기간 형식이 올바르지 않습니다',
  INVALID_AGENCY_KIND_COMBINATION: '지원하지 않는 신고 종류와 기관의 조합입니다',
  PROFILE_REQUIRED: '사업장 정보를 먼저 입력하세요',
  NO_CONFIRMED_SETTLEMENT: '확정된 연말정산 내역이 없습니다',
  IDEMPOTENCY_CONFLICT: '동일한 요청이 이미 처리 중이거나 완료되었습니다',
  FORBIDDEN: '권한이 없습니다',
  BRANCH_FORBIDDEN: '소속 지점의 데이터에만 접근할 수 있습니다',
  INVALID_SUPPLEMENT_FIELD: '올바르지 않은 보충 입력 항목입니다',
};

export const VALIDATION_CODES: Record<string, string> = {
  DUPLICATE_PERSON: '동일 인물이 중복 포함되었습니다',
  SITE_NO_FORMAT: '사업장관리번호 형식이 올바르지 않습니다',
  REQUIRED: '필수 입력 항목입니다',
  CONTROL_CHAR: '제어 문자는 입력할 수 없습니다',
  FORMULA_LIKE: '수식 형태의 값은 입력할 수 없습니다',
  CHARSET: '지원하지 않는 문자가 포함되어 있습니다',
  BYTE_LENGTH: '입력 가능한 바이트 길이를 초과했습니다',
  CODE_INVALID: '유효하지 않은 코드입니다',
  AMOUNT_RANGE: '금액이 유효 범위를 벗어났습니다',
  DATE_INVALID: '날짜 형식이 올바르지 않습니다',
  SUM_MISMATCH: '합계 금액이 일치하지 않습니다',
  PREMIUM_MISMATCH: '보험료 계산 금액이 불일치합니다',
  DATE_ORDER: '시작일과 종료일 순서가 올바르지 않습니다',
  SUPPLEMENT_RANGE: '보충 입력값이 유효 범위를 벗어났습니다',
};

export const ALL_ERROR_MESSAGES: Record<string, string> = {
  ...API_ERROR_CODES,
  ...VALIDATION_CODES,
};

export const FILING_ERRORS_KOREAN_STRINGS: string[] = [
  ...Array.from(new Set(Object.values(ALL_ERROR_MESSAGES))),
];

export function isWarningCode(code: string): boolean {
  return code === 'FORMULA_LIKE' || code === 'PREMIUM_MISMATCH';
}

export function messageFor(code: string, params?: { year?: string | number }): string {
  const template = ALL_ERROR_MESSAGES[code];
  if (!template) {
    return `처리하지 못했습니다(${code})`;
  }
  if (code === 'FORM_NOT_AVAILABLE' && params?.year) {
    return template.replace('{연도}', String(params.year));
  }
  return template;
}
