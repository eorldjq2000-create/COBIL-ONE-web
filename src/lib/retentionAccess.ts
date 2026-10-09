import { RankWeight, RankType } from '@/constants/rankWeight';
import { kstEndOfDayAfter } from '@/lib/kst';

export interface RetentionAccessParams {
  documentDate: string; // ISO date or YYYY-MM-DD
  extensionMonthsPurchased?: number; // Total purchased extension months
  isAdminOverride?: boolean; // Audit / emergency access override
  retentionUntil?: string | null; // YYYY-MM-DD
}

export function isDocumentAccessible(params: RetentionAccessParams): boolean {
  const { documentDate, extensionMonthsPurchased = 0, isAdminOverride = false, retentionUntil } = params;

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

  let finalExpiry = expiryDate;
  if (retentionUntil && typeof retentionUntil === 'string') {
    const trimmed = retentionUntil.trim();
    if (trimmed) {
      const untilDate = new Date(trimmed.includes('T') ? trimmed : `${trimmed}T00:00:00+09:00`);
      if (!isNaN(untilDate.getTime())) {
        const untilEndOfDay = kstEndOfDayAfter(untilDate);
        if (untilEndOfDay.getTime() > finalExpiry.getTime()) {
          finalExpiry = untilEndOfDay;
        }
      }
    }
  }

  const now = new Date();
  return now <= finalExpiry;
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

