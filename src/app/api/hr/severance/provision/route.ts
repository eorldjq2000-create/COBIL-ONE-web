import { NextRequest, NextResponse } from 'next/server';
import { adminDb } from '@/lib/firebaseAdmin';
import { apiError } from '@/lib/apiErrorResponse';
import { calculateSeverancePay } from '@/lib/hr/laborComplianceEngine';
import { verifyTokenWithMfa } from '@/lib/api-auth';
import { toKstDateString } from '@/lib/kst';

export const dynamic = 'force-dynamic';

function hasSeveranceAccess(userData: any): boolean {
  if (!userData) return false;
  if (userData.role === 'master' || userData.role === 'admin') return true;
  if (userData.rank === '대표') return true;
  if (userData.custom_permissions?.canViewAllPayroll === true) return true;
  return false;
}

export async function GET(req: NextRequest) {
  try {
    const authResult = await verifyTokenWithMfa(req);
    if ('error' in authResult) return NextResponse.json({ error: authResult.error }, { status: authResult.status });
    const { userData } = authResult;
    const company_code = userData?.company_code;
    if (!company_code) return NextResponse.json({ error: 'No company' }, { status: 400 });

    if (!hasSeveranceAccess(userData)) {
      return NextResponse.json({ error: '퇴직충당금 접근 권한이 없습니다.' }, { status: 403 });
    }

    const staffSnap = await adminDb.collection('Users').where('company_code', '==', company_code).get();
    const baseDate = toKstDateString();

    let totalSeveranceEstimated = 0;
    const missingJoinDateStaff: any[] = [];
    const staffSeveranceList: any[] = [];

    for (const doc of staffSnap.docs) {
      const d = doc.data();
      const joinDate = d.join_date;

      if (!joinDate) {
        missingJoinDateStaff.push({
          staff_id: doc.id,
          staff_name: d.name || d.user_name || '임직원',
          department: d.department || '미지정',
          join_date: null,
          join_date_missing: true,
          is_eligible: false,
          severance_pay: 0,
        });
        continue;
      }

      const rawSalary = d.base_salary !== undefined ? d.base_salary : d.salary;
      const salary = Number(rawSalary);
      const hasSalary = !isNaN(salary) && salary > 0;

      if (!hasSalary) {
        staffSeveranceList.push({
          staff_id: doc.id,
          staff_name: d.name || d.user_name || '임직원',
          department: d.department || '미지정',
          join_date: joinDate,
          service_days: 0,
          is_eligible: false,
          severance_pay: 0,
          salary_info: '급여 정보 없음',
          join_date_missing: false,
        });
        continue;
      }

      const recent3MonthsTotal = salary * 3;
      const result = calculateSeverancePay({
        joinDate,
        retireDate: baseDate,
        recent3MonthsTotalWages: recent3MonthsTotal,
        recent3MonthsDays: 92,
      });

      totalSeveranceEstimated += result.severancePay;
      const isEligible = result.serviceDays >= 365;

      staffSeveranceList.push({
        staff_id: doc.id,
        staff_name: d.name || d.user_name || '임직원',
        department: d.department || '미지정',
        join_date: joinDate,
        service_days: result.serviceDays,
        is_eligible: isEligible,
        severance_pay: result.severancePay,
        salary_info: `${salary.toLocaleString()}원`,
        join_date_missing: false,
      });
    }

    return NextResponse.json({
      success: true,
      base_date: baseDate,
      total_staff_count: staffSnap.size,
      eligible_staff_count: staffSeveranceList.filter((s: any) => s.is_eligible).length,
      total_severance_estimated: totalSeveranceEstimated,
      staff_list: staffSeveranceList,
      missing_join_date_staff: missingJoinDateStaff,
      join_date_missing_staff: missingJoinDateStaff,
      join_date_missing_count: missingJoinDateStaff.length,
    });
  } catch (err: any) {
    return apiError(err);
  }
}

export async function POST(req: NextRequest) {
  try {
    const authResult = await verifyTokenWithMfa(req);
    if ('error' in authResult) return NextResponse.json({ error: authResult.error }, { status: authResult.status });
    const { uid, userData } = authResult;
    const company_code = userData?.company_code;
    if (!company_code) return NextResponse.json({ error: 'No company' }, { status: 400 });

    if (!hasSeveranceAccess(userData)) {
      return NextResponse.json({ error: '퇴직충당금 전표 설정 권한이 없습니다.' }, { status: 403 });
    }

    const body = await req.json();
    const { provision_amount, description = '기말 퇴직급여충당부채 자동 설정 전표' } = body;

    const amount = Math.max(0, Number(provision_amount || 0));
    if (amount <= 0) return NextResponse.json({ error: '충당부채 금액은 0보다 커야 합니다.' }, { status: 400 });

    const companyRef = adminDb.collection('Companies').doc(company_code);
    const entryRef = companyRef.collection('JournalEntries').doc();
    const roundedAmount = Math.round(amount);

    await entryRef.set({
      type: 'MANUAL',
      date: toKstDateString(),
      description,
      total_amount: roundedAmount,
      lines: [
        {
          account_code: '806',
          account_name: '퇴직급여',
          debit: roundedAmount,
          credit: 0,
        },
        {
          account_code: '295',
          account_name: '퇴직급여충당부채',
          debit: 0,
          credit: roundedAmount,
        },
      ],
      status: 'DRAFT',
      source: 'SEVERANCE_PROVISION',
      created_by: uid,
      created_at: new Date().toISOString(),
    });

    return NextResponse.json({ success: true, journal_entry_id: entryRef.id, provision_amount: roundedAmount });
  } catch (err: any) {
    return apiError(err);
  }
}
