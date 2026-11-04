import { FieldValue } from 'firebase-admin/firestore';
import {
  ChecklistFailedError,
  FiscalYearClosedError,
} from '@/lib/finance/yearClose';
import { logWORMEvent } from '@/lib/audit/wormLogger';
import { queryYearCloseStatus } from './yearCloseQuery.service';
import { type YearCloseStartResult } from './types';

export async function startYearClose(
  db: any,
  company_code: string,
  year: number,
  uid: string
): Promise<YearCloseStartResult> {
  const queryRes = await queryYearCloseStatus(db, company_code, year);

  if (queryRes.status === 'CLOSED') {
    throw new FiscalYearClosedError();
  }

  if (!queryRes.checklist.can_start) {
    throw new ChecklistFailedError(queryRes.checklist.blockers);
  }

  const fiscalYearRef = db
    .collection('Companies')
    .doc(company_code)
    .collection('FiscalYears')
    .doc(String(year));

  const docData = {
    status: 'CLOSING' as const,
    checklist: queryRes.checklist,
    updated_at: FieldValue.serverTimestamp(),
    updated_by: uid,
  };

  await fiscalYearRef.set(docData, { merge: true });

  try {
    await logWORMEvent({
      company_code,
      operator_uid: uid,
      actionType: 'UPDATE',
      targetModule: 'FiscalYears',
      targetId: String(year),
      reason: `${year}회계연도 결산 시작 (상태: CLOSING)`,
      before_state: { status: queryRes.status },
      after_state: { status: 'CLOSING' },
    });
  } catch (auditErr: unknown) {
    console.error('[year-close start WORM audit error]', auditErr);
  }

  return {
    success: true,
    year,
    status: 'CLOSING',
    checklist: queryRes.checklist,
  };
}
