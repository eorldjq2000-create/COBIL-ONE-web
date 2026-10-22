// 팝빌 규격 상수 표 — 호스트·경로·헤더·필드 리터럴 분리
export const POPBILL_HOSTS = {
  AUTH: 'https://auth.linkhub.co.kr',
  API_TEST: 'https://popbill-test.linkhub.co.kr',
  API_LIVE: 'https://popbill.linkhub.co.kr',
} as const;

export const SERVICE_ID = {
  TEST: 'POPBILL_TEST',
  LIVE: 'POPBILL',
} as const;

export const TOKEN_SCOPE = ['member', '110'] as const;
export const TOKEN_FORWARDED = '*' as const;

export const HEADERS = {
  AUTHORIZATION: 'Authorization',
  CONTENT_TYPE: 'Content-Type',
  LH_VERSION: 'X-LH-Version',
  LH_DATE: 'X-LH-Date',
  LH_FORWARDED: 'X-LH-Forwarded',
  METHOD_OVERRIDE: 'X-HTTP-Method-Override',
  APPLICATION_JSON: 'application/json',
  APPLICATION_JSON_UTF8: 'application/json;charset=utf-8',
  LH_VERSION_VALUE: '2.0',
} as const;

export const OVERRIDE = {
  ISSUE: 'ISSUE',
  CANCEL_ISSUE: 'CANCELISSUE',
} as const;

export const PATHS = {
  TAXINVOICE: '/Taxinvoice',
  TOKEN_SUFFIX: '/Token',
} as const;

export const INVOICE_FIXED = {
  CHARGE_DIRECTION: '정과금',
  PURPOSE_TYPE: '영수',
  INVOICEE_TYPE: '사업자',
  TAX_TYPE_TAXABLE: '과세',
  TAX_TYPE_ZERO: '영세',
  ISSUE_TYPE_NORMAL: '정발행',
} as const;

export const INVOICE_EMAIL_FIELDS: null = null;

export type VendorCategory =
  | 'DUPLICATE'
  | 'NOT_FOUND'
  | 'TOKEN_EXPIRED'
  | 'AUTH'
  | 'POINTS'
  | 'CERT';

export const VENDOR_CODE_TABLE: Readonly<Record<string, VendorCategory>> = {
  '-11001038': 'DUPLICATE',
  '-11001039': 'DUPLICATE',
  '-11010029': 'DUPLICATE',
  '-11000005': 'NOT_FOUND',
  '-99000026': 'TOKEN_EXPIRED',
  '-10000032': 'AUTH',
  '-99000016': 'AUTH',
  '-99010005': 'AUTH',
  '-99010007': 'AUTH',
  '-99010013': 'AUTH',
  '-99005005': 'POINTS',
  '-99005013': 'POINTS',
  '-10004000': 'CERT',
};

export interface StateTableEntry {
  readonly stateCode: number;
  readonly name: string;
  readonly ntsStatus: 'WAITING' | 'SENT' | 'SUCCESS' | 'FAILED' | null;
  readonly reverse: 'REQUESTED' | 'REFUSED' | 'CANCELED' | null;
}

export const STATE_TABLE: readonly StateTableEntry[] = [
  { stateCode: 100, name: '임시저장', ntsStatus: null, reverse: null },
  { stateCode: 200, name: '역발행대기', ntsStatus: null, reverse: 'REQUESTED' },
  { stateCode: 300, name: '발행완료', ntsStatus: 'WAITING', reverse: null },
  { stateCode: 301, name: '전송전', ntsStatus: 'WAITING', reverse: null },
  { stateCode: 302, name: '전송대기', ntsStatus: 'WAITING', reverse: null },
  { stateCode: 303, name: '전송중', ntsStatus: 'SENT', reverse: null },
  { stateCode: 304, name: '전송성공', ntsStatus: 'SUCCESS', reverse: null },
  { stateCode: 305, name: '전송실패', ntsStatus: 'FAILED', reverse: null },
  { stateCode: 400, name: '거부', ntsStatus: null, reverse: 'REFUSED' },
  { stateCode: 500, name: '역발행취소', ntsStatus: null, reverse: 'CANCELED' },
  { stateCode: 600, name: '발행취소', ntsStatus: null, reverse: null },
];

export const FIELD_NAMES = {
  NTSCONFIRM_NUM_LOWER: 'ntsconfirmNum',
  NTS_CONFIRM_NUM_CAMEL: 'ntsConfirmNum',
  NTS_RESULT: 'ntsresult',
  NTS_SEND_ERR_CODE: 'ntssendErrCode',
} as const;
