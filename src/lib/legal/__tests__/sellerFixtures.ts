export const sellerEnvironment = {
  NEXT_PUBLIC_SELLER_COMPANY_NAME: 'Example Supplier',
  NEXT_PUBLIC_SELLER_CEO_NAME: 'Example Representative',
  NEXT_PUBLIC_SELLER_BUSINESS_NUMBER: '000-00-00000',
  NEXT_PUBLIC_SELLER_MAIL_ORDER_REPORT_NUMBER: '예시 통신판매 신고번호',
  NEXT_PUBLIC_SELLER_ADDRESS: '예시시 예시로 1',
  NEXT_PUBLIC_SELLER_PHONE: '02-0000-0000',
  NEXT_PUBLIC_SELLER_EMAIL: 'support@example.invalid',
  NEXT_PUBLIC_SELLER_OPERATING_HOURS: '평일 09시~18시',
  NEXT_PUBLIC_SELLER_CPO_NAME: 'Example Privacy Officer',
  NEXT_PUBLIC_SELLER_CPO_TITLE: '개인정보 보호책임자',
  NEXT_PUBLIC_SELLER_CPO_POSITION: '개인정보 보호팀장',
  NEXT_PUBLIC_SELLER_CPO_EMAIL: 'privacy@example.invalid',
  NEXT_PUBLIC_SELLER_CPO_PHONE: '02-0000-0001',
  NEXT_PUBLIC_SELLER_SERVICE_NAME: 'ExampleERP (EXAMPLE)',
  NEXT_PUBLIC_SELLER_SERVICE_SHORT_NAME: 'ExampleERP',
  NEXT_PUBLIC_SELLER_PRIVACY_URL: 'https://example.invalid/ko/privacy',
};

export type SellerEnvName = keyof typeof sellerEnvironment;
export const sellerEnvNames = Object.keys(sellerEnvironment) as SellerEnvName[];
