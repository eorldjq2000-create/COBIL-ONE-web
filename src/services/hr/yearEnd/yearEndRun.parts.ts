import { adminDb } from '@/lib/firebaseAdmin';
import { toKstDateTimeString } from '@/lib/kst';
import { docBranchUid } from '@/lib/branch/docBranch';
import { logWORMEvent } from '@/lib/audit/wormLogger';
import { TAX_TABLE_2026 } from '@/lib/hr/yearEnd/taxTable2026';
import { aggregate } from '@/lib/hr/yearEnd/aggregate.logic';
import { journalCrosscheck } from '@/lib/hr/yearEnd/journalCrosscheck.logic';
import { computeSettlement } from '@/lib/hr/yearEnd/computeSettlement.logic';
import type { YearEndDeductionInputs } from '@/lib/hr/yearEnd/types';
import {
  checkMonthsLocked,
  validateYearBody,
} from './yearEndService.parts';

export async function runYearEndSettlement(
  company_code: string,
  year: number,
  operator_uid: string,
  userData?: any
) {
  if (validateYearBody(year) === null) {
    return { error: '유효한 연도가 아닙니다.', statusCode: 400 };
  }

  const payrollSnap = await adminDb
    .collection('Companies')
    .doc(company_code)
    .collection('Payrolls')
    .where('month', '>=', `${year}-01`)
    .where('month', '<=', `${year}-12`)
    .get();

  const payrollDocs = payrollSnap.docs.map((d: any) => ({ id: d.id, ...d.data() }));
  const aggResults = aggregate(payrollDocs, year);

  let journalDiffWarning: 'JOURNAL_DIFF' | null = null;
  try {
    const jSnap = await adminDb
      .collection('Companies')
      .doc(company_code)
      .collection('JournalEntries')
      .where('source', '==', 'PAYROLL')
      .get();
    journalDiffWarning = journalCrosscheck(payrollDocs, jSnap.docs.map((d: any) => d.data()));
  } catch {
    // 재무 모듈 미구독 시 생략
  }

  let processedCount = 0;
  let skippedCount = 0;
  const warnings: Array<{ uid?: string; warning: string; error?: string }> = [];
  const settlements: any[] = [];

  for (const emp of aggResults) {
    const settleRef = adminDb
      .collection('Companies')
      .doc(company_code)
      .collection('YearEndSettlements')
      .doc(`${year}_${emp.uid}`);

    const existingSnap = await settleRef.get();
    if (existingSnap.exists && existingSnap.data()?.state === 'CONFIRMED') {
      skippedCount++;
      warnings.push({ uid: emp.uid, warning: 'CONFIRMED_ALREADY_SKIPPED' });
      continue;
    }

    try {
      const empPayrolls = payrollDocs.filter(
        (p: any) => (p.employee_uid ?? p.uid) === emp.uid
      );
      const hasNaN = empPayrolls.some((p: any) =>
        Object.values(p).some((v) => typeof v === 'number' && Number.isNaN(v))
      );
      if (hasNaN) {
        throw new Error('NaN 입력 감지: 급여 계산 오류');
      }

      const inputSnap = await adminDb
        .collection('Companies')
        .doc(company_code)
        .collection('YearEndDeductionInputs')
        .doc(`${year}_${emp.uid}`)
        .get();

      const empWarnings: string[] = [...(emp.warnings || [])];
      let inputs: YearEndDeductionInputs;
      if (inputSnap.exists) {
        const d = inputSnap.data();
        inputs = { dependents_count: d.dependents_count, children_8_20: d.children_8_20 ?? 0 };
      } else {
        inputs = { dependents_count: 1, children_8_20: 0 };
        empWarnings.push('DEFAULT_INPUT');
      }

      const lockCheck = await checkMonthsLocked(company_code, emp.months);
      if (!lockCheck.allLocked) {
        empWarnings.push('UNLOCKED_MONTH');
      }
      if (journalDiffWarning) {
        empWarnings.push(journalDiffWarning);
      }

      const computed = computeSettlement(emp.annual, inputs, TAX_TABLE_2026);
      const combinedWarnings = Array.from(new Set([...empWarnings, ...(computed.warnings || [])]));

      const settlementDoc = {
        year,
        uid: emp.uid,
        employee_name: emp.employee_name,
        annual: emp.annual,
        computed,
        tax_table_version: TAX_TABLE_2026.version,
        verified: false,
        source_payroll_ids: emp.source_payroll_ids,
        warnings: combinedWarnings,
        state: 'DRAFT' as const,
        branch_uid: docBranchUid({ source: emp, actor: userData }),
        updated_at: toKstDateTimeString(),
      };

      await settleRef.set(settlementDoc);
      processedCount++;
      settlements.push(settlementDoc);
    } catch (computeErr) {
      warnings.push({ uid: emp.uid, warning: 'COMPUTE_FAILED', error: String(computeErr) });
    }
  }

  try {
    await logWORMEvent({
      company_code,
      operator_uid,
      actionType: 'CREATE',
      targetModule: 'YearEnd',
      targetId: String(year),
      reason: '연말정산 집계 실행',
      after_state: { count: processedCount, year, type: 'RUN' },
    });
  } catch (err) {
    console.error('[WORM] YearEnd run log failed:', err);
  }

  return {
    success: true,
    year,
    total_employees: aggResults.length,
    processed: processedCount,
    skipped_confirmed: skippedCount,
    warnings,
    settlements,
  };
}
