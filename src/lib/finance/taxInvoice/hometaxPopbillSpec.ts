export const HOMETAX_POPBILL_HOSTS = {
  AUTH: 'https://auth.linkhub.co.kr',
  API_TEST: 'https://popbill-test.linkhub.co.kr',
  API_LIVE: 'https://popbill.linkhub.co.kr',
} as const;

export const HOMETAX_SERVICE_ID = {
  TEST: 'POPBILL_TEST',
  LIVE: 'POPBILL',
} as const;

export const HOMETAX_TOKEN_SCOPE = ['member', '111'] as const;

export const HOMETAX_PATHS = {
  CERTIFICATE: '/HTTaxinvoice/Certificate',
  CERTIFICATE_POPUP: '/HTTaxinvoice/GetCertificatePopUpURL',
  REQUEST_JOB: '/HTTaxinvoice/RequestJob',
  JOB_STATE_PREFIX: '/HTTaxinvoice',
} as const;

export const HOMETAX_VENDOR_CODES = {
  CERT_NOT_REGISTERED: [-11010005, -11010017, -11010020],
} as const;
