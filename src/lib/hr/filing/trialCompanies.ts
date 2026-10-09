/**
 * 4대보험·원천세 신고 자사/시범 대상 회사 코드 상수 및 판정 (§3-1, D20)
 */

export const FILING_TRIAL_COMPANIES = {
  SELF: [] as string[],
  PILOT: [] as string[],
};

export function companyKindFor(cc: string): 'SELF' | 'PILOT' | null {
  if (!cc) return null;
  if (FILING_TRIAL_COMPANIES.SELF.includes(cc)) {
    return 'SELF';
  }
  if (FILING_TRIAL_COMPANIES.PILOT.includes(cc)) {
    return 'PILOT';
  }
  return null;
}
