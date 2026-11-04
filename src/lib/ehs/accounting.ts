import { assertMonthOpen, AccountingMonthLockedError } from '@/lib/finance/monthLock';

export async function validateEhsAccountingDate(
  db: any,
  company_code: string,
  dateStr?: string,
  tx?: any
): Promise<void> {
  if (!dateStr || typeof dateStr !== 'string') return;
  const trimmed = dateStr.trim();
  if (!trimmed) return;

  try {
    await assertMonthOpen(db, company_code, trimmed, tx);
  } catch (err: unknown) {
    if (err instanceof AccountingMonthLockedError) {
      throw err;
    }
    throw err;
  }
}
