import { adminDb } from '@/lib/firebaseAdmin';
import {
  buildPremiumLedgerRow,
  type PayrollDocInput,
} from '@/lib/hr/insurance/premiumLedger.logic';
import type { InsurancePremiumLedgerRow } from '@/lib/hr/insurance/types';
import { isValidMonthString } from './insuranceValidation';

export async function generateInsuranceLedger(
  company_code: string,
  month: string
): Promise<{
  success?: boolean;
  count?: number;
  locked?: boolean;
  truncated?: boolean;
  error?: string;
  statusCode?: number;
}> {
  if (!isValidMonthString(month)) {
    return {
      error: '유효한 YYYY-MM 형식의 month가 필요합니다.',
      statusCode: 400,
    };
  }

  const trimmedMonth = month.trim();
  const companyDoc = adminDb.collection('Companies').doc(company_code);

  const lockSnap = await companyDoc
    .collection('PayrollLocks')
    .doc(trimmedMonth)
    .get();
  const isLocked = lockSnap.exists && Boolean(lockSnap.data()?.locked);

  const payrollsSnap = await companyDoc
    .collection('Payrolls')
    .where('month', '==', trimmedMonth)
    .limit(1000)
    .get();

  const truncated = payrollsSnap.docs.length >= 1000;
  const ledgerCol = companyDoc.collection('InsurancePremiumLedger');

  let count = 0;
  const writePromises: Promise<any>[] = [];

  for (const doc of payrollsSnap.docs) {
    const data = doc.data() as PayrollDocInput;
    const row = buildPremiumLedgerRow({
      ...data,
      id: doc.id,
      month: trimmedMonth,
      uid: data.uid || (data as any).employee_uid || doc.id.split('_')[1] || '',
    });

    if (!row) {
      continue;
    }

    const docId = `${trimmedMonth}_${row.uid}`;
    writePromises.push(ledgerCol.doc(docId).set(row, { merge: true }));
    count++;
  }

  if (writePromises.length > 0) {
    await Promise.all(writePromises);
  }

  return {
    success: true,
    count,
    locked: isLocked,
    truncated,
  };
}

export async function getInsuranceLedger(
  company_code: string,
  month: string
): Promise<{
  success?: boolean;
  list?: InsurancePremiumLedgerRow[];
  locked?: boolean;
  error?: string;
  statusCode?: number;
}> {
  if (!isValidMonthString(month)) {
    return {
      error: '유효한 YYYY-MM 형식의 month가 필요합니다.',
      statusCode: 400,
    };
  }

  const trimmedMonth = month.trim();
  const companyDoc = adminDb.collection('Companies').doc(company_code);

  const lockSnap = await companyDoc
    .collection('PayrollLocks')
    .doc(trimmedMonth)
    .get();
  const isLocked = lockSnap.exists && Boolean(lockSnap.data()?.locked);

  const snap = await companyDoc
    .collection('InsurancePremiumLedger')
    .where('month', '==', trimmedMonth)
    .get();

  const list = snap.docs.map((d: any) => d.data() as InsurancePremiumLedgerRow);

  return {
    success: true,
    list,
    locked: isLocked,
  };
}
