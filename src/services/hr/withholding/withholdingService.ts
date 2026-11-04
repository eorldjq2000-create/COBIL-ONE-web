import {
  UnconfirmedPayrollItem,
  WithholdingDiff,
  WithholdingSnapshot,
  WithholdingSummary,
} from '@/lib/hr/withholding/types';
import { aggregateWithholding } from '@/lib/hr/withholding/aggregator';
import { calculateWithholdingDiff } from '@/lib/hr/withholding/diff';
import { logWORMEvent } from '@/lib/audit/wormLogger';

export interface WithholdingReportResult {
  live_summary: WithholdingSummary;
  snapshot: WithholdingSnapshot | null;
  diff: WithholdingDiff | null;
  unconfirmed_payrolls: UnconfirmedPayrollItem[];
  is_confirmed: boolean;
}

export async function fetchRawData(db: any, company_code: string, yearMonth: string) {
  const compRef = db.collection('Companies').doc(company_code);

  // 1. 해당 월 Payrolls 조회
  const payrollsSnap = await compRef.collection('Payrolls').where('month', '==', yearMonth).get();
  const allPayrolls = payrollsSnap.docs.map((d: any) => ({ id: d.id, ...d.data() }));

  const confirmedPayrolls: any[] = [];
  const unconfirmed_payrolls: UnconfirmedPayrollItem[] = [];

  for (const p of allPayrolls) {
    const isPaid = p.status === 'PAID' || p.status === 'CONFIRMED' || p.is_confirmed === true;
    if (isPaid) {
      confirmedPayrolls.push(p);
    } else {
      unconfirmed_payrolls.push({
        id: p.id,
        employee_uid: p.employee_uid,
        employee_name: p.employee_name || '이름 없음',
        month: p.month || yearMonth,
        status: p.status || 'PENDING',
        gross_amount: Number(p.gross_amount ?? p.gross_salary ?? p.base_salary ?? 0),
      });
    }
  }

  // 2. 퇴직금 조회 (Severance)
  let severances: any[] = [];
  try {
    const sevSnap = await compRef.collection('Severance').where('retire_month', '==', yearMonth).get();
    severances = sevSnap.docs.map((d: any) => ({ id: d.id, ...d.data() }));
  } catch {
    severances = [];
  }

  return { confirmedPayrolls, unconfirmed_payrolls, severances, allPayrolls };
}

export async function getWithholdingData(
  db: any,
  company_code: string,
  yearMonth: string
): Promise<WithholdingReportResult> {
  const { confirmedPayrolls, unconfirmed_payrolls, severances } = await fetchRawData(
    db,
    company_code,
    yearMonth
  );

  const live_summary = aggregateWithholding(confirmedPayrolls, severances, yearMonth);

  // 3. 확정 스냅샷 조회
  const reportRef = db
    .collection('Companies')
    .doc(company_code)
    .collection('WithholdingReports')
    .doc(yearMonth);

  const reportSnap = await reportRef.get();
  let snapshot: WithholdingSnapshot | null = null;
  let diff: WithholdingDiff | null = null;

  if (reportSnap.exists) {
    snapshot = reportSnap.data() as WithholdingSnapshot;
    diff = calculateWithholdingDiff(live_summary, {
      year_month: snapshot.year_month,
      rows: snapshot.rows,
      total: snapshot.total,
      is_confirmed: true,
    });
    live_summary.is_confirmed = true;
    live_summary.confirmed_at = snapshot.confirmed_at;
    live_summary.confirmed_by = snapshot.confirmed_by;
  }

  return {
    live_summary,
    snapshot,
    diff,
    unconfirmed_payrolls,
    is_confirmed: Boolean(snapshot),
  };
}

export async function finalizeWithholdingReport(
  db: any,
  company_code: string,
  yearMonth: string,
  actor: { uid: string; name?: string }
): Promise<WithholdingSnapshot> {
  const { confirmedPayrolls, unconfirmed_payrolls, severances } = await fetchRawData(
    db,
    company_code,
    yearMonth
  );

  if (unconfirmed_payrolls.length > 0) {
    const err: any = new Error(
      `지급 확정되지 않은 급여(${unconfirmed_payrolls.length}건)가 있어 확정할 수 없습니다.`
    );
    err.code = 'UNCONFIRMED_PAYROLL_EXISTS';
    err.status = 409;
    throw err;
  }

  const live_summary = aggregateWithholding(confirmedPayrolls, severances, yearMonth);
  const nowIso = new Date().toISOString();

  const snapshot: WithholdingSnapshot = {
    year_month: yearMonth,
    status: 'CONFIRMED',
    confirmed_at: nowIso,
    confirmed_by: actor.name || actor.uid,
    rows: live_summary.rows,
    total: live_summary.total,
    payroll_ids: confirmedPayrolls.map((p) => p.id),
    severance_ids: severances.map((s) => s.id),
  };

  const reportRef = db
    .collection('Companies')
    .doc(company_code)
    .collection('WithholdingReports')
    .doc(yearMonth);

  await reportRef.set(snapshot);

  try {
    await logWORMEvent({
      company_code,
      operator_uid: actor.uid,
      actionType: 'CREATE',
      targetModule: 'HR_WITHHOLDING',
      targetId: yearMonth,
      changesAfter: {
        total_paid: snapshot.total.total_paid,
        income_tax: snapshot.total.income_tax,
        people: snapshot.total.people,
      },
    });
  } catch (err) {
    console.error('[WHT-1] logWORMEvent failed (non-blocking):', err);
  }

  return snapshot;
}
