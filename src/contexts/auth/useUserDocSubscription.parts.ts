import type { AppUser } from './types';

/**
 * 사용자 객체의 레거시 날짜 필드(체험 종료일, 생성일, 구독 종료일)를 보정한다.
 */
export function fillLegacyUserDates(
  builtUser: AppUser | null,
  companyDataCache: any,
  baseUserData: any
): void {
  if (!builtUser) return;
  const u = builtUser as any;
  if (u.trial_ends_at === undefined) {
    u.trial_ends_at =
      companyDataCache?.trial_ends_at ?? baseUserData?.trial_ends_at ?? null;
  }
  if (u.created_at === undefined) {
    u.created_at =
      companyDataCache?.created_at ?? baseUserData?.created_at ?? null;
  }
  if (
    u.subscription_end_date === undefined ||
    u.subscription_end_date === null
  ) {
    u.subscription_end_date =
      companyDataCache?.subscription_end_date ??
      companyDataCache?.subscriptionEndDate ??
      null;
  }
}
