import { NextResponse } from 'next/server';
import { apiError } from '@/lib/apiErrorResponse';
import { StaffInviteError } from '@/services/hr/acceptStaffInvite';
import { REGISTER_ERROR_MAP } from './resolveJoinBranch';

export function handleRegisterStaffError(error: unknown) {
  if (error instanceof StaffInviteError) {
    return NextResponse.json(
      { error: error.message, code: error.code },
      { status: error.status }
    );
  }
  const msg = (error as { message?: string })?.message || '';
  const mapped = REGISTER_ERROR_MAP[msg];
  if (mapped) {
    return NextResponse.json(
      { error: mapped.error, code: mapped.code },
      { status: mapped.status }
    );
  }
  return apiError(error, '직원 가입 처리 중 서버 오류가 발생했습니다.', 500);
}
