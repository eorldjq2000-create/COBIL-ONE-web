import { RankWeight, RankType } from '@/constants/rankWeight';

export interface RetentionAccessParams {
  documentDate: string; // ISO date or YYYY-MM-DD
  extensionMonthsPurchased?: number; // Total purchased extension months
  isAdminOverride?: boolean; // Audit / emergency access override
}

export function isDocumentAccessible(params: RetentionAccessParams): boolean {
  const { documentDate, extensionMonthsPurchased = 0, isAdminOverride = false } = params;

  if (isAdminOverride) {
    return true;
  }

  if (!documentDate) {
    return false;
  }

  const docDate = new Date(documentDate);
  if (isNaN(docDate.getTime())) {
    return false;
  }

  // Base free retention: 5 years
  const expiryDate = new Date(docDate);
  expiryDate.setFullYear(expiryDate.getFullYear() + 5);

  // Add purchased extension months
  if (extensionMonthsPurchased > 0) {
    expiryDate.setMonth(expiryDate.getMonth() + extensionMonthsPurchased);
  }

  const now = new Date();
  return now <= expiryDate;
}

export function canUserOverrideRetentionLock(user: { role?: string; rank?: string } | null | undefined): boolean {
  if (!user) return false;
  if (user.role === 'master') return true;
  if (user.rank && (user.rank in RankWeight)) {
    const weight = RankWeight[user.rank as RankType];
    if (weight >= 90) return true;
  }
  return false;
}
