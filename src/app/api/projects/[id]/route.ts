import { NextRequest, NextResponse } from 'next/server';
import { getAdminDb } from '@/lib/firebase-admin';
import { verifyUser } from '@/lib/api-auth';
import { apiError } from '@/lib/apiErrorResponse';
import { getProjectWithDetails, transitionProjectStatus } from '@/services/projects/projectService';

interface RouteContext {
  params: Promise<{ id: string }> | { id: string };
}

export async function GET(request: NextRequest, context: RouteContext) {
  try {
    const auth = await verifyUser(request);
    if ('error' in auth || !auth.uid || !auth.userData) {
      return NextResponse.json(
        { error: auth.error || '인증이 필요합니다.' },
        { status: auth.status || 401 }
      );
    }
    const { userData } = auth;
    const cc = userData.company_code;
    if (!cc) {
      return NextResponse.json({ error: '소속 회사 코드가 없습니다.' }, { status: 400 });
    }

    const resolvedParams = await Promise.resolve(context.params);
    const projectId = resolvedParams?.id;
    if (!projectId) {
      return NextResponse.json({ error: '프로젝트 ID가 필요합니다.' }, { status: 400 });
    }

    const adminDb = getAdminDb();
    const result = await getProjectWithDetails({
      adminDb,
      company_code: cc,
      userData,
      projectId,
    });

    return NextResponse.json({ success: true, ...result });
  } catch (err: unknown) {
    const status = typeof (err as { status?: unknown })?.status === 'number' ? (err as { status: number }).status : 500;
    return apiError(err, '프로젝트 상세 조회 실패', status);
  }
}

export async function DELETE(request: NextRequest, context: RouteContext) {
  try {
    const auth = await verifyUser(request);
    if ('error' in auth || !auth.uid || !auth.userData) {
      return NextResponse.json(
        { error: auth.error || '인증이 필요합니다.' },
        { status: auth.status || 401 }
      );
    }
    const { userData } = auth;
    const cc = userData.company_code;
    if (!cc) {
      return NextResponse.json({ error: '소속 회사 코드가 없습니다.' }, { status: 400 });
    }

    const resolvedParams = await Promise.resolve(context.params);
    const projectId = resolvedParams?.id;
    if (!projectId) {
      return NextResponse.json({ error: '프로젝트 ID가 필요합니다.' }, { status: 400 });
    }

    const adminDb = getAdminDb();
    // 프로젝트 삭제 요청은 CANCELLED 상태 전이로 안전하게 처리
    const cancelled = await transitionProjectStatus({
      adminDb,
      company_code: cc,
      userData,
      input: {
        action: 'TRANSITION_STATUS',
        project_id: projectId,
        target_status: 'CANCELLED',
        note: '프로젝트 취소 처리',
      },
    });

    return NextResponse.json({ success: true, project: cancelled });
  } catch (err: unknown) {
    const status = typeof (err as { status?: unknown })?.status === 'number' ? (err as { status: number }).status : 500;
    return apiError(err, '프로젝트 취소 처리 실패', status);
  }
}
