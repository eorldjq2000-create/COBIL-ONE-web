import type { InsurancePremiumLedgerRow } from '@/lib/hr/insurance/types';
import { hasPermission } from '@/utils/permissions/clientPermissions';

export interface BannerInfo {
  showBanner: boolean;
  notice: string;
  residentNumberGuide: string;
}

export function determineBanner(options?: { layoutVerified?: boolean }): BannerInfo {
  const isVerified = options?.layoutVerified === true;
  if (isVerified) {
    return {
      showBanner: false,
      notice: '',
      residentNumberGuide: '',
    };
  }
  return {
    showBanner: true,
    notice: '※ 세무사 검증 전 참고용 — 신고에 사용 금지 (layoutVerified: false)',
    residentNumberGuide: '주민등록번호는 저장되지 않습니다. 다운로드 후 직접 입력하세요',
  };
}

export function formatMonthlyIncome(income: number | null | undefined): string {
  if (income == null || Number.isNaN(income)) {
    return '미입력';
  }
  return `${Math.floor(income).toLocaleString('ko-KR')}원`;
}

export function formatEmployeeName(name?: string | null, maxLen = 20): string {
  if (!name || typeof name !== 'string') {
    return '-';
  }
  const trimmed = name.trim();
  if (!trimmed) {
    return '-';
  }
  if (trimmed.length > maxLen) {
    return `${trimmed.slice(0, maxLen)}...`;
  }
  return trimmed;
}

export function getInsuranceStatusBadge(state?: string | null): {
  label: string;
  variant: 'active' | 'lost' | 'not_enrolled';
} {
  if (state === 'ACTIVE') {
    return { label: '가입', variant: 'active' };
  }
  if (state === 'LOST') {
    return { label: '상실', variant: 'lost' };
  }
  return { label: '미가입', variant: 'not_enrolled' };
}

export function getEventTypeBadge(type?: string | null): {
  label: string;
  variant: 'acquire' | 'lose';
} {
  if (type === 'ACQUIRE') {
    return { label: '취득신고', variant: 'acquire' };
  }
  return { label: '상실신고', variant: 'lose' };
}

export function getFilingStateBadge(state?: string | null): {
  label: string;
  variant: 'draft' | 'exported' | 'filed';
} {
  if (state === 'EXPORTED') {
    return { label: '다운로드완료', variant: 'exported' };
  }
  if (state === 'FILED') {
    return { label: '신고완료', variant: 'filed' };
  }
  return { label: '초안', variant: 'draft' };
}

const MISMATCH_LABEL_MAP: Record<string, string> = {
  PENSION_MISMATCH: '국민연금 불일치',
  HEALTH_MISMATCH: '건강보험 불일치',
  LTC_MISMATCH: '요양보험 불일치',
  EMPLOYMENT_MISMATCH: '고용보험 불일치',
  BASE_MISMATCH: '보수총액 불일치',
};

export function getLedgerMismatchBadges(row?: InsurancePremiumLedgerRow | null): string[] {
  if (!row || !Array.isArray(row.mismatch_flags) || row.mismatch_flags.length === 0) {
    return [];
  }
  return row.mismatch_flags.map((flag) => MISMATCH_LABEL_MAP[flag] || '불일치');
}

export function hasLedgerMismatch(row?: InsurancePremiumLedgerRow | null): boolean {
  return Boolean(row?.mismatch_flags && row.mismatch_flags.length > 0);
}

export function validateLedgerMonth(month: string | null | undefined): {
  isValid: boolean;
  error?: string;
} {
  if (!month || !month.trim()) {
    return {
      isValid: false,
      error: '조회할 연월(YYYY-MM)을 선택해주세요.',
    };
  }
  if (!/^\d{4}-(0[1-9]|1[0-2])$/.test(month.trim())) {
    return {
      isValid: false,
      error: '유효한 YYYY-MM 형식이어야 합니다.',
    };
  }
  return { isValid: true };
}

export interface LedgerSummary {
  totalCount: number;
  mismatchCount: number;
  totalWorker: number;
  totalEmployer: number;
}

export function computeLedgerSummary(
  rows: InsurancePremiumLedgerRow[] = []
): LedgerSummary {
  let mismatchCount = 0;
  let totalWorker = 0;
  let totalEmployer = 0;

  for (const row of rows) {
    if (hasLedgerMismatch(row)) {
      mismatchCount += 1;
    }
    if (row.worker) {
      totalWorker +=
        (row.worker.pension || 0) +
        (row.worker.health || 0) +
        (row.worker.ltc || 0) +
        (row.worker.employment || 0);
    }
    if (row.employer) {
      totalEmployer +=
        (row.employer.pension || 0) +
        (row.employer.health || 0) +
        (row.employer.ltc || 0) +
        (row.employer.employment || 0) +
        (row.employer.industrial || 0);
    }
  }

  return {
    totalCount: rows.length,
    mismatchCount,
    totalWorker,
    totalEmployer,
  };
}

export type InsuranceTabKey = 'calculator' | 'status' | 'draft' | 'ledger';

export function canAccessInsuranceTab(
  tab: 'status' | 'draft' | 'ledger',
  user: any
): boolean {
  if (!user || typeof user !== 'object') return false;
  if (user.role === 'master' || user.role === 'admin') return true;
  if (user.rank === '대표') return true;
  if (user.custom_permissions?.canViewAllPayroll === true) return true;
  if (tab === 'status' || tab === 'draft') {
    return hasPermission(user, 'canWriteHR');
  }
  return false;
}

export function getVisibleInsuranceTabs(user: any): InsuranceTabKey[] {
  const tabs: InsuranceTabKey[] = ['calculator'];
  if (canAccessInsuranceTab('status', user)) {
    tabs.push('status', 'draft');
  }
  if (canAccessInsuranceTab('ledger', user)) {
    tabs.push('ledger');
  }
  return tabs;
}
