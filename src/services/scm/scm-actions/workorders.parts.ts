import { NextResponse } from 'next/server';

export function getPinFailureMessage(role: 'WORKER' | 'MANAGER', reason?: string): string {
  if (role === 'WORKER') {
    if (reason === 'NOT_FOUND') return '1차 작업자 사번을 찾을 수 없습니다.';
    if (reason === 'NO_PIN_SET') return '이 작업자는 아직 PIN을 설정하지 않았습니다 — 본인 계정으로 로그인 후 설정에서 PIN을 먼저 등록해주세요.';
    if (reason === 'INVALID_PIN') return '1차 작업자 PIN이 일치하지 않습니다.';
    if (reason === 'NOT_APPROVED') return '1차 작업자 계정은 아직 관리자 승인 대기 중입니다.';
    return '1차 담당 작업자 PIN 서명 검증 실패';
  } else {
    if (reason === 'NOT_FOUND') return '2차 공장장/QA 사번을 찾을 수 없습니다.';
    if (reason === 'NO_PIN_SET') return '이 공장장/QA 직원은 아직 PIN을 설정하지 않았습니다 — 본인 계정으로 로그인 후 설정에서 PIN을 먼저 등록해주세요.';
    if (reason === 'INVALID_PIN') return '2차 공장장/QA PIN이 일치하지 않습니다.';
    if (reason === 'NOT_APPROVED') return '2차 공장장/QA 계정은 아직 관리자 승인 대기 중입니다.';
    return '2차 공장장/QA 책임자 PIN 승인 검증 실패';
  }
}

export async function logPinFailureAudit(params: {
  companyRef: any;
  uid: string;
  eventType: string;
  description: string;
  role: 'WORKER' | 'MANAGER';
  reason?: string;
  branchUid: string;
}): Promise<NextResponse> {
  const auditRef = params.companyRef.collection('AuditTrailLogs').doc();
  await auditRef.set({
    event_type: params.eventType,
    operator_id: params.uid,
    timestamp: new Date().toISOString(),
    description: params.description,
    target_role: params.role,
    failure_reason: params.reason,
    branch_uid: params.branchUid,
  });

  const msg = getPinFailureMessage(params.role, params.reason);
  return NextResponse.json({ error: msg, reason: params.reason }, { status: 400 });
}
