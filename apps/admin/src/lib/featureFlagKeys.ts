// 무역 서류(T-6)도 이 파일에 키를 추가한다.
export const GLOBAL_FLAG_KEYS = ['isAutoPayReady', 'isDocAiReady'] as const;
export const COMPANY_FLAG_KEYS = ['isDemoMode', 'docAiPilot'] as const;

export type GlobalFlagKey = (typeof GLOBAL_FLAG_KEYS)[number];
export type CompanyFlagKey = (typeof COMPANY_FLAG_KEYS)[number];

export function isGlobalFlagKey(k: unknown): k is GlobalFlagKey {
  return typeof k === 'string' && (GLOBAL_FLAG_KEYS as readonly string[]).includes(k);
}

export function isCompanyFlagKey(k: unknown): k is CompanyFlagKey {
  return typeof k === 'string' && (COMPANY_FLAG_KEYS as readonly string[]).includes(k);
}
