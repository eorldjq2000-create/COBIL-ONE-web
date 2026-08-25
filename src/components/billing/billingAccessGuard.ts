import { AppUser } from '@/contexts/AuthContext';

/**
 * Billing Admin & Master Role Guard
 * 회사 최고 관리자(대표이사/master)만 결제 수단 및 플랜 변경에 접근할 수 있도록 검증
 */
export function isBillingAdmin(user: AppUser | null | undefined): boolean {
  if (!user) return false;

  // 1. 최고 마스터 역할
  if (user.role === 'master') {
    return true;
  }

  // 2. 사장/대표이사/CEO 직급 확인
  const rank = (user.rank || '').toUpperCase();
  if (rank === 'MASTER' || rank === 'CEO' || rank === '대표' || rank === '대표이사') {
    return true;
  }

  return false;
}
