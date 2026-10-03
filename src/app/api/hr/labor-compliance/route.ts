import { apiError } from '@/lib/apiErrorResponse';
import { NextRequest, NextResponse } from 'next/server';
import { verifyUser } from '@/lib/api-auth';
import {
  checkWeekly52Hours,
  calculateSeverancePay,
  calculateAnnualLeaveAllowance,
} from '@/lib/hr/laborComplianceEngine';

export async function POST(req: NextRequest) {
  try {
    const authResult = await verifyUser(req);
    if ('error' in authResult) {
      return NextResponse.json({ error: authResult.error }, { status: authResult.status });
    }
    const company_code = authResult.userData?.company_code;
    if (!company_code) {
      return NextResponse.json({ error: 'Unauthorized' }, { status: 401 });
    }

    const body = await req.json();
    const { type, payload } = body;

    if (!type || !payload) {
      return NextResponse.json(
        { error: '필수 매개변수 (type, payload)가 누락되었습니다.' },
        { status: 400 }
      );
    }

    if (type === 'WEEKLY_52_HOURS') {
      const { regularHours, overtimeHours, nightHours, holidayHours } = payload;
      if (
        regularHours === undefined ||
        overtimeHours === undefined ||
        nightHours === undefined ||
        holidayHours === undefined
      ) {
        return NextResponse.json(
          { error: '주 52시간 검증 필드(regularHours, overtimeHours, nightHours, holidayHours)가 누락되었습니다.' },
          { status: 400 }
        );
      }
      const result = checkWeekly52Hours({
        regularHours: Number(regularHours),
        overtimeHours: Number(overtimeHours),
        nightHours: Number(nightHours),
        holidayHours: Number(holidayHours),
      });
      return NextResponse.json({ success: true, data: result });
    }

    if (type === 'SEVERANCE') {
      const { joinDate, retireDate, recent3MonthsTotalWages } = payload;
      if (!joinDate || !retireDate || recent3MonthsTotalWages === undefined) {
        return NextResponse.json(
          { error: '퇴직금 계산 필수 필드(joinDate, retireDate, recent3MonthsTotalWages)가 누락되었습니다.' },
          { status: 400 }
        );
      }
      const result = calculateSeverancePay({
        joinDate,
        retireDate,
        recent3MonthsTotalWages: Number(recent3MonthsTotalWages),
        recent3MonthsDays: payload.recent3MonthsDays ? Number(payload.recent3MonthsDays) : 92,
      });
      return NextResponse.json({ success: true, data: result });
    }

    if (type === 'ANNUAL_LEAVE') {
      const { unusedDays, monthlyOrdinarySalary } = payload;
      if (unusedDays === undefined || monthlyOrdinarySalary === undefined) {
        return NextResponse.json(
          { error: '연차수당 계산 필수 필드(unusedDays, monthlyOrdinarySalary)가 누락되었습니다.' },
          { status: 400 }
        );
      }
      const result = calculateAnnualLeaveAllowance({
        unusedDays: Number(unusedDays),
        monthlyOrdinarySalary: Number(monthlyOrdinarySalary),
        monthlyContractHours: payload.monthlyContractHours ? Number(payload.monthlyContractHours) : 209,
      });
      return NextResponse.json({ success: true, data: result });
    }

    return NextResponse.json({ error: `알 수 없는 type입니다: ${type}` }, { status: 400 });
  } catch (error: any) {
    return apiError(error);
  }
}
