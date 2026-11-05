import type { Firestore } from 'firebase-admin/firestore';
import { Timestamp } from 'firebase-admin/firestore';
import type { MonthlyCostRun } from '@/lib/costing/types';

export class MonthNotLockedError extends Error {
  readonly status = 409;
  readonly code = 'ACCOUNTING_MONTH_NOT_LOCKED';
  constructor(month: string) {
    super(`${month} 회계 마감 후 계산할 수 있습니다.`);
    this.name = 'MonthNotLockedError';
  }
}

export async function assertMonthIsLocked(db: Firestore, company_code: string, month: string): Promise<void> {
  const lockDoc = await db.collection('Companies').doc(company_code).collection('AccountingLocks').doc(month).get();
  if (!lockDoc.exists || lockDoc.data()?.locked !== true) {
    throw new MonthNotLockedError(month);
  }
}

export function getKstMonthBounds(month: string): { startKst: Timestamp; endKst: Timestamp } {
  const [yStr, mStr] = month.split('-');
  const y = parseInt(yStr, 10);
  const m = parseInt(mStr, 10);
  const startKst = Timestamp.fromDate(new Date(`${month}-01T00:00:00+09:00`));
  const nextY = m === 12 ? y + 1 : y;
  const nextM = m === 12 ? 1 : m + 1;
  const endKst = Timestamp.fromDate(new Date(`${nextY}-${String(nextM).padStart(2, '0')}-01T00:00:00+09:00`));
  return { startKst, endKst };
}

export function extractOrderMonth(data: any): string | null {
  const candidate = data.completed_at || data.completion_date || data.due_date || data.date;
  if (!candidate) return null;
  if (typeof candidate === 'string') {
    const match = candidate.match(/^\d{4}-\d{2}/);
    return match ? match[0] : null;
  }
  if (typeof candidate.toDate === 'function') {
    const d = candidate.toDate();
    const kstDate = new Date(d.getTime() + 9 * 3600 * 1000);
    return kstDate.toISOString().slice(0, 7);
  }
  if (candidate instanceof Date) {
    const kstDate = new Date(candidate.getTime() + 9 * 3600 * 1000);
    return kstDate.toISOString().slice(0, 7);
  }
  return null;
}

export async function getCostRun(db: Firestore, company_code: string, month: string): Promise<MonthlyCostRun | null> {
  const snap = await db.collection('Companies').doc(company_code).collection('CostRuns').doc(month).get();
  if (!snap.exists) return null;
  return snap.data() as MonthlyCostRun;
}

export async function listCostRuns(db: Firestore, company_code: string): Promise<MonthlyCostRun[]> {
  const snap = await db.collection('Companies').doc(company_code).collection('CostRuns').get();
  return snap.docs.map((d) => d.data() as MonthlyCostRun);
}
