import { apiError } from '@/lib/apiErrorResponse';
import { NextRequest, NextResponse } from 'next/server';
import { verifyUser } from '@/lib/api-auth';
import { logWORMEvent } from '@/lib/audit/wormLogger';

export interface AuditLogPayload {
  actionType: 'CREATE' | 'UPDATE' | 'DELETE' | 'APPROVAL' | 'LOGIN' | 'ASSIGN_MEMBERS' | 'UPDATE_ALLOWED_MODULES';
  targetModule: string;
  targetId: string;
  changesBefore?: any;
  changesAfter?: any;
  userIp?: string;
  userAgent?: string;
}

export async function POST(req: NextRequest) {
  try {
    const authResult = await verifyUser(req);
    if (authResult.error || !authResult.userData) {
      return NextResponse.json({ error: authResult.error || 'Unauthorized' }, { status: authResult.status || 401 });
    }
    const uid = authResult.uid;
    const userCompanyCode = authResult.userData.company_code;

    if (!userCompanyCode || !uid) {
      return NextResponse.json({ error: 'Unauthorized' }, { status: 401 });
    }

    const payload: AuditLogPayload = await req.json();

    if (!payload.actionType || !payload.targetModule || !payload.targetId) {
      return NextResponse.json({ error: '유효하지 않은 감사 로그 데이터입니다.' }, { status: 400 });
    }

    const result = await logWORMEvent({
      actionType: payload.actionType,
      targetModule: payload.targetModule,
      targetId: payload.targetId,
      changesBefore: payload.changesBefore,
      changesAfter: payload.changesAfter,
      userIp: payload.userIp,
      userAgent: payload.userAgent,
      company_code: userCompanyCode,
      operator_uid: uid,
    });

    return NextResponse.json({
      success: true,
      logId: result.logId,
      wormHash: result.wormHash,
    });
  } catch (error: any) {
    return apiError(error);
  }
}

