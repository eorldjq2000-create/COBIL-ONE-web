import { getAdminDb } from '@/lib/firebase-admin';
import { toKstDateString } from '@/lib/kst';
import {
  computeLeaveGrants,
  addMonthsCivil,
  addDaysCivil,
  LeaveMode,
  LeaveBucket,
  LeaveGrant,
} from '@/lib/hr/leaveEntitlement';
import { countLeaveHours, resolveLeaveBucket } from '@/lib/hr/leaveTypes';

export interface BucketBalance {
  allocated_hours: number;
  adjusted_hours: number;
  used_hours: number;
  pending_hours: number;
  balance_hours: number;
  available_hours: number;
  period_start: string | null;
  period_end: string | null;
}

export interface LeaveBalanceResult {
  uid: string;
  company_code: string;
  asOf: string;
  mode: LeaveMode;
  join_date: string | null;
  join_date_missing: boolean;
  annual: BucketBalance;
  monthly: BucketBalance;
  grants: LeaveGrant[];
  hire_date_basis_total?: { annual_days: number; monthly_days: number };
}

export async function getLeavePolicy(company_code: string, firestore?: any) {
  const db = firestore || getAdminDb();
  const hrDoc = await db.collection('Companies').doc(company_code).collection('Settings').doc('HR').get();
  const policy = hrDoc.data()?.leave_policy;
  if (!policy?.mode) return { mode: 'OFF' as LeaveMode };
  return { mode: policy.mode as LeaveMode, updated_at: policy.updated_at, updated_by: policy.updated_by };
}

export async function getLeaveBalance(
  company_code: string,
  uid: string,
  asOfParam?: string,
  options?: { firestore?: any; overrideMode?: LeaveMode }
): Promise<LeaveBalanceResult> {
  const db = options?.firestore || getAdminDb();
  const asOf = asOfParam || toKstDateString();
  const policyMode = options?.overrideMode || (await getLeavePolicy(company_code, db)).mode;

  const userDoc = await db.collection('Users').doc(uid).get();
  const joinDate: string | null = userDoc.data()?.join_date || null;
  const grants = computeLeaveGrants({ joinDate, asOf, mode: policyMode });

  const monthlyGrants = grants.filter((g) => g.bucket === 'MONTHLY');
  const annualGrants = grants.filter((g) => g.bucket === 'ANNUAL');
  const allocMonthly = monthlyGrants.reduce((sum, g) => sum + g.days * 8, 0);
  const allocAnnual = annualGrants.reduce((sum, g) => sum + g.days * 8, 0);

  // 버킷 기간 산출
  const monthlyStart = joinDate || null;
  const monthlyEnd = joinDate ? addDaysCivil(addMonthsCivil(joinDate, 12), -1) : null;

  let annualStart: string | null = null;
  let annualEnd: string | null = null;
  if (policyMode === 'OFF') {
    const yr = asOf.slice(0, 4);
    annualStart = `${yr}-01-01`;
    annualEnd = `${yr}-12-31`;
  } else if (annualGrants.length > 0) {
    annualStart = annualGrants[0].grantDate;
    annualEnd = annualGrants[0].expireDate;
  } else if (joinDate) {
    annualStart = addMonthsCivil(joinDate, 12);
    annualEnd = addDaysCivil(addMonthsCivil(joinDate, 24), -1);
  }

  // 조정(LeaveAdjustments) 조회
  let adjMonthly = 0;
  let adjAnnual = 0;
  const adjSnap = await db.collection('Companies').doc(company_code).collection('LeaveAdjustments').where('uid', '==', uid).get();
  adjSnap.forEach((doc: any) => {
    const adj = doc.data();
    const eff = adj.effective_date;
    if (adj.bucket === 'MONTHLY' && monthlyStart && monthlyEnd && eff >= monthlyStart && eff <= monthlyEnd) {
      adjMonthly += adj.hours || 0;
    } else if (adj.bucket === 'ANNUAL' && annualStart && annualEnd && eff >= annualStart && eff <= annualEnd) {
      adjAnnual += adj.hours || 0;
    }
  });

  // 신청(LeaveRequests) 조회
  let usedMonthly = 0, pendMonthly = 0, usedAnnual = 0, pendAnnual = 0;
  const reqSnap = await db.collection('Companies').doc(company_code).collection('LeaveRequests').where('uid', '==', uid).get();
  reqSnap.forEach((doc: any) => {
    const req = doc.data();
    if (req.status === 'REJECTED') return;

    const bucket: LeaveBucket | null = req.leave_bucket || resolveLeaveBucket({
      type: req.type, joinDate, startDate: req.start_date, requestedHours: req.leave_hours,
    });
    if (!bucket) return;

    const hours = typeof req.leave_hours === 'number'
      ? req.leave_hours
      : countLeaveHours({ type: req.type, startDate: req.start_date, endDate: req.end_date });

    const isApproved = req.status === 'APPROVED';
    const isPending = req.status === 'PENDING' || req.status === 'IN_PROGRESS';

    if (bucket === 'MONTHLY' && monthlyStart && monthlyEnd && req.start_date >= monthlyStart && req.start_date <= monthlyEnd) {
      if (isApproved) usedMonthly += hours;
      if (isPending) pendMonthly += hours;
    } else if (bucket === 'ANNUAL' && annualStart && annualEnd && req.start_date >= annualStart && req.start_date <= annualEnd) {
      if (isApproved) usedAnnual += hours;
      if (isPending) pendAnnual += hours;
    }
  });

  const monBal = allocMonthly + adjMonthly - usedMonthly;
  const annBal = allocAnnual + adjAnnual - usedAnnual;

  let hireBasis: { annual_days: number; monthly_days: number } | undefined;
  if (policyMode === 'FISCAL_JAN1' && joinDate) {
    const hg = computeLeaveGrants({ joinDate, asOf, mode: 'HIRE_DATE' });
    hireBasis = {
      annual_days: hg.filter((g) => g.bucket === 'ANNUAL').reduce((s, g) => s + g.days, 0),
      monthly_days: hg.filter((g) => g.bucket === 'MONTHLY').reduce((s, g) => s + g.days, 0),
    };
  }

  return {
    uid, company_code, asOf, mode: policyMode,
    join_date: joinDate, join_date_missing: !joinDate,
    monthly: {
      allocated_hours: allocMonthly, adjusted_hours: adjMonthly, used_hours: usedMonthly,
      pending_hours: pendMonthly, balance_hours: monBal, available_hours: monBal - pendMonthly,
      period_start: monthlyStart, period_end: monthlyEnd,
    },
    annual: {
      allocated_hours: allocAnnual, adjusted_hours: adjAnnual, used_hours: usedAnnual,
      pending_hours: pendAnnual, balance_hours: annBal, available_hours: annBal - pendAnnual,
      period_start: annualStart, period_end: annualEnd,
    },
    grants, hire_date_basis_total: hireBasis,
  };
}
