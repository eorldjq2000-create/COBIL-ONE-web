import { NextRequest, NextResponse } from 'next/server';
import { adminDb, adminAuth } from '@/lib/firebaseAdmin';
import { apiError } from '@/lib/apiErrorResponse';
import { calculateSeverancePay } from '@/lib/hr/laborComplianceEngine';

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
    const authHeader = req.headers.get('Authorization');
    if (!authHeader?.startsWith('Bearer ')) return NextResponse.json({ error: 'Unauthorized' }, { status: 401 });
    const token = authHeader.split('Bearer ')[1];
    const decoded = await adminAuth.verifyIdToken(token);
    const userDoc = await adminDb.collection('Users').doc(decoded.uid).get();
    const userData = userDoc.data();
    const company_code = userData?.company_code;
    if (!company_code) return NextResponse.json({ error: 'No company' }, { status: 400 });

    if (!hasSeveranceAccess(userData)) {
      return NextResponse.json({ error: '퇴직충당금 접근 권한이 없습니다.' }, { status: 403 });
    }

    const staffSnap = await adminDb.collection('Users').where('company_code', '==', company_code).get();
    const baseDate = new Date().toISOString().slice(0, 10);

    let totalSeveranceEstimated = 0;
    const staffSeveranceList = staffSnap.docs.map((doc: FirebaseFirestore.QueryDocumentSnapshot) => {
      const d = doc.data();
      const joinDate = d.join_date || d.created_at?.slice?.(0, 10) || baseDate;
      const rawSalary = d.base_salary !== undefined ? d.base_salary : d.salary;
      const salary = Number(rawSalary);
      const hasSalary = !isNaN(salary) && salary > 0;

      if (!hasSalary) {
        return {
          staff_id: doc.id,
          staff_name: d.name || d.user_name || '임직원',
          department: d.department || '미지정',
          join_date: joinDate,
          service_days: 0,
          is_eligible: false,
          severance_pay: 0,
          salary_info: '급여 정보 없음',
        };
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

      return {
        staff_id: doc.id,
        staff_name: d.name || d.user_name || '임직원',
        department: d.department || '미지정',
        join_date: joinDate,
        service_days: result.serviceDays,
        is_eligible: isEligible,
        severance_pay: result.severancePay,
        salary_info: `${salary.toLocaleString()}원`,
      };
    });

    return NextResponse.json({
      success: true,
      base_date: baseDate,
      total_staff_count: staffSnap.size,
      eligible_staff_count: staffSeveranceList.filter((s: any) => s.is_eligible).length,
      total_severance_estimated: totalSeveranceEstimated,
      staff_list: staffSeveranceList,
    });
  } catch (err: any) {
    return apiError(err);
  }
}

export async function POST(req: NextRequest) {
  try {
    const authHeader = req.headers.get('Authorization');
    if (!authHeader?.startsWith('Bearer ')) return NextResponse.json({ error: 'Unauthorized' }, { status: 401 });
    const token = authHeader.split('Bearer ')[1];
    const decoded = await adminAuth.verifyIdToken(token);
    const userDoc = await adminDb.collection('Users').doc(decoded.uid).get();
    const userData = userDoc.data();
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

    await entryRef.set({
      date: new Date().toISOString().slice(0, 10),
      description,
      debit: amount,
      credit: 0,
      amount,
      account_code: '889',
      account_title: '퇴직급여(판관비)',
      voucher_type: '결산',
      status: 'DRAFT',
      created_by: decoded.uid,
      created_at: new Date().toISOString(),
    });

    return NextResponse.json({ success: true, journal_entry_id: entryRef.id, provision_amount: amount });
  } catch (err: any) {
    return apiError(err);
  }
}
