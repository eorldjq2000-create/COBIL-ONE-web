import { NextRequest, NextResponse } from 'next/server';
import { verifyUser } from '@/lib/api-auth';
import { canUserOverrideRetentionLock } from '@/lib/retentionAccess';
import { logWORMEvent } from '@/lib/audit/wormLogger';

export async function POST(req: NextRequest) {
  try {
    const authResult = await verifyUser(req);
    if (authResult.error || !authResult.userData) {
      return NextResponse.json({ error: authResult.error || 'Unauthorized' }, { status: authResult.status || 401 });
    }

    const { company_code, role, rank } = authResult.userData;
    const uid = authResult.uid || '';

    if (!company_code) {
      return NextResponse.json({ error: '소속 회사 정보가 누락되었습니다.' }, { status: 403 });
    }

    const canOverride = canUserOverrideRetentionLock({ role, rank });
    if (!canOverride) {
      return NextResponse.json(
        { error: '잠긴 문서의 예외열람 권한이 없습니다. (이사/대표 또는 master 계정 필요)' },
        { status: 403 }
      );
    }

    const body = await req.json().catch(() => ({}));
    const { targetModule, targetId, audit_access_reason } = body;

    if (!targetModule || !targetId || !audit_access_reason?.trim()) {
      return NextResponse.json(
        { error: '대상 모듈(targetModule), 문서ID(targetId), 사유(audit_access_reason)는 필수 입력 사항입니다.' },
        { status: 400 }
      );
    }

    const clientIp = req.headers.get('x-forwarded-for') || req.headers.get('x-real-ip') || 'unknown';
    const userAgent = req.headers.get('user-agent') || 'unknown';

    // Log emergency access event to WORM Audit Log
    const wormResult = await logWORMEvent({
      company_code,
      operator_uid: uid,
      actionType: 'UPDATE', // or specific access type
      targetModule: `RETENTION_LOCK_OVERRIDE:${targetModule}`,
      targetId,
      changesBefore: { is_locked: true },
      changesAfter: {
        unlocked_by_override: true,
        audit_access_reason: audit_access_reason.trim(),
        user_rank: rank,
        user_role: role,
      },
      userIp: clientIp,
      userAgent,
    });

    return NextResponse.json({
      success: true,
      message: '감사대응 예외열람 승인 및 WORM 감사로그 기록이 완료되었습니다.',
      logId: wormResult.logId,
      wormHash: wormResult.wormHash,
    });
  } catch (error: any) {
    console.error('Audit retention override error:', error);
    return NextResponse.json({ error: error.message || '서버 오류' }, { status: 500 });
  }
}
