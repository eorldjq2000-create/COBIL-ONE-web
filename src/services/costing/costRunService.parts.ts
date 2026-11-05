import type { Firestore } from 'firebase-admin/firestore';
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

export function extractOrderMonth(data: any): string | null {
  const candidate = data.due_date || data.date || data.completed_at || data.created_at;
  if (!candidate) return null;
  if (typeof candidate === 'string') {
    const match = candidate.match(/^\d{4}-\d{2}/);
    return match ? match[0] : null;
  }
  if (typeof candidate.toDate === 'function') {
    return candidate.toDate().toISOString().slice(0, 7);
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
