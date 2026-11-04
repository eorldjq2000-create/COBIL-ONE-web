import { z } from 'zod';

export const CODEF_CONSENT_VERSION = '2026-11-04';

export const CodefConsentSchema = z.object({
  collection: z.literal(true),
  third_party: z.literal(true),
  version: z.literal(CODEF_CONSENT_VERSION),
});

export type CodefConsentInput = z.infer<typeof CodefConsentSchema>;

export interface ConsentNoticeRow {
  label: string;
  value: string;
}

export interface ConsentNoticeDetail {
  id: 'collection' | 'third_party';
  title: string;
  rows: ConsentNoticeRow[];
}

export const CODEF_COLLECTION_NOTICE: ConsentNoticeDetail = {
  id: 'collection',
  title: '(필수) 법인카드 및 은행 계좌 거래내역 자동 수집·이용 동의',
  rows: [
    { label: '수집·이용 목적', value: '법인카드 승인내역 및 은행 계좌 거래내역 자동 수집·경비 처리' },
    { label: '수집 항목', value: '로그인 아이디, 카드 승인내역, 은행 계좌 거래내역(거래일시·적요·입출금액·잔액·계좌번호 일부)' },
    { label: '보유 및 이용 기간', value: '연결 키는 연결 해제 시 즉시 파기, 수집한 내역은 회계 증빙으로 5년(국세기본법)' },
    { label: '비밀번호 처리', value: '비밀번호는 저장하지 않음(암호화 전송 후 즉시 폐기)' },
    { label: '동의 거부 권리 및 불이익', value: '동의를 거부할 수 있으며, 거부하면 자동 수집만 사용할 수 없고 엑셀 업로드·직접 입력은 그대로 쓸 수 있음' },
  ],
};

export const CODEF_THIRD_PARTY_NOTICE: ConsentNoticeDetail = {
  id: 'third_party',
  title: '(필수) 헥토데이터(CODEF) 개인정보 제3자 제공 동의',
  rows: [
    { label: '제공받는 자', value: '헥토데이터 주식회사(CODEF 서비스)' },
    { label: '제공 목적', value: '카드사·은행 연결 및 거래내역 조회 대행' },
    { label: '제공 항목', value: '로그인 아이디·암호화된 비밀번호, 기관 코드' },
    { label: '보유 및 이용 기간', value: '조회 처리 후 즉시 파기(연결 키는 연결 해제 시)' },
    { label: '동의 거부 권리 및 불이익', value: '동의를 거부할 수 있으며, 거부하면 자동 수집만 사용할 수 없고 엑셀 업로드·직접 입력은 그대로 쓸 수 있음' },
  ],
};

export const CODEF_REFUSAL_GUIDE = '동의를 거부할 수 있으며, 거부하면 자동 수집만 사용할 수 없고 엑셀 업로드·직접 입력은 그대로 쓸 수 있음';
