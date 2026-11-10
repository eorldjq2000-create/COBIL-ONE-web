/** 공개 고지용 설정. NEXT_PUBLIC 값은 빌드 시 고정되므로 변경 후 다시 빌드한다. */
export interface BusinessInfo {
  companyName: string;
  ceoName: string;
  businessNumber: string;
  address: string;
  mailOrderReportNumber: string;
  customerCenter: { phone: string; email: string; operatingHours: string };
}

/** 미지정은 기존 고지 유지, 명시적인 null·빈 값은 누락 사실을 표시한다. */
export function publicSellerValue(value: string | null | undefined, fallback: string): string {
  return value === undefined ? fallback : value?.trim() || '미설정';
}

const companyName = process.env.NEXT_PUBLIC_SELLER_COMPANY_NAME;
const serviceName = process.env.NEXT_PUBLIC_SELLER_SERVICE_NAME;
const serviceShortName = process.env.NEXT_PUBLIC_SELLER_SERVICE_SHORT_NAME;
const address = process.env.NEXT_PUBLIC_SELLER_ADDRESS;
const phone = process.env.NEXT_PUBLIC_SELLER_PHONE;
const email = process.env.NEXT_PUBLIC_SELLER_EMAIL;
const operatingHours = process.env.NEXT_PUBLIC_SELLER_OPERATING_HOURS;
const override = (value: string | undefined) =>
  value === undefined ? undefined : publicSellerValue(value, '');

export const LEGAL_CONFIG = {
  businessInfo: {
    companyName: publicSellerValue(companyName, '코빌(COBIL)'),
    ceoName: publicSellerValue(process.env.NEXT_PUBLIC_SELLER_CEO_NAME, '정지우'),
    businessNumber: publicSellerValue(process.env.NEXT_PUBLIC_SELLER_BUSINESS_NUMBER, '143-29-02140'),
    address: publicSellerValue(address, '부산광역시 사상구 백양대로 880, 113동 501호(모라동, 우신아파트)'),
    mailOrderReportNumber: publicSellerValue(
      process.env.NEXT_PUBLIC_SELLER_MAIL_ORDER_REPORT_NUMBER, '제 2026-부산사상구-0315 호',
    ),
    customerCenter: {
      phone: publicSellerValue(phone, '010-9275-9991'),
      email: publicSellerValue(email, 'eorldjq2000@gmail.com'),
      operatingHours: publicSellerValue(operatingHours, '평일 10시~17시 (주말 및 공휴일 휴무)'),
    },
  } satisfies BusinessInfo,
  privacyOfficer: {
    name: publicSellerValue(process.env.NEXT_PUBLIC_SELLER_CPO_NAME, '정지우'),
    title: publicSellerValue(process.env.NEXT_PUBLIC_SELLER_CPO_TITLE, '최고정보보호책임자'),
    position: publicSellerValue(process.env.NEXT_PUBLIC_SELLER_CPO_POSITION, 'CEO / 대표'),
    email: publicSellerValue(process.env.NEXT_PUBLIC_SELLER_CPO_EMAIL, 'eorldjq2000@gmail.com'),
    phone: publicSellerValue(process.env.NEXT_PUBLIC_SELLER_CPO_PHONE, '010-5635-7776'),
  },
  serviceName: publicSellerValue(serviceName, '코빌원(COBIL-ONE)'),
  serviceShortName: publicSellerValue(serviceShortName, publicSellerValue(serviceName, '코빌원')),
  // 기존 문서마다 다른 띄어쓰기·축약 주소·운영시간을 기본값에서만 보존한다.
  privacyServiceName: publicSellerValue(serviceName, '코빌원 (COBIL-ONE)'),
  dpaAddress: publicSellerValue(address, '부산광역시 사상구 백양대로 880, 113동 501호'),
  privacyUrl: publicSellerValue(
    process.env.NEXT_PUBLIC_SELLER_PRIVACY_URL, 'https://cobilone.cobil.kr/ko/privacy',
  ),
  // 번역 사전의 원문 키는 유지하고, 지정한 공개 값만 번역 결과에 주입한다.
  textOverrides: {
    companyName: override(companyName),
    serviceName: override(serviceName),
    serviceShortName: override(serviceShortName ?? serviceName),
    phone: override(phone),
    email: override(email),
    operatingHours: override(operatingHours),
  },
};
