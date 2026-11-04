import { NextRequest, NextResponse } from 'next/server';
import { getAdminDb } from '@/lib/firebase-admin';
import { verifyUser } from '@/lib/api-auth';
import { apiError } from '@/lib/apiErrorResponse';
import {
  CreateProjectSchema,
  ProjectActionSchema,
} from '@/lib/projects/projectSchema';
import {
  createProject,
  updateProject,
  transitionProjectStatus,
  updateMilestone,
  listProjects,
} from '@/services/projects/projectService';

export async function GET(request: NextRequest) {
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

    const { searchParams } = new URL(request.url);
    const status = searchParams.get('status') || undefined;
    const search = searchParams.get('search') || undefined;
    const client_id = searchParams.get('client_id') || undefined;
    const branches = searchParams.get('branches') || undefined;

    const adminDb = getAdminDb();
    const projects = await listProjects({
      adminDb,
      company_code: cc,
      userData,
      queryOptions: { status, search, client_id, branches },
    });

    return NextResponse.json({ success: true, projects });
  } catch (err: unknown) {
    const status = typeof (err as { status?: unknown })?.status === 'number' ? (err as { status: number }).status : 500;
    return apiError(err, '프로젝트 목록 조회 실패', status);
  }
}

export async function POST(request: NextRequest) {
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

    const body = await request.json().catch(() => null);
    if (!body || typeof body !== 'object') {
      return NextResponse.json({ error: '요청 본문이 유효하지 않습니다.' }, { status: 400 });
    }

    const adminDb = getAdminDb();

    // action이 없는 단순 POST는 기본 프로젝트 생성으로 처리
    if (!('action' in body)) {
      const parsed = CreateProjectSchema.safeParse(body);
      if (!parsed.success) {
        return NextResponse.json({ error: '프로젝트 생성 입력값이 올바르지 않습니다.' }, { status: 400 });
      }
      const project = await createProject({ adminDb, company_code: cc, userData, input: parsed.data });
      return NextResponse.json({ success: true, project }, { status: 201 });
    }

    const parsedAction = ProjectActionSchema.safeParse(body);
    if (!parsedAction.success) {
      return NextResponse.json({ error: '유효하지 않은 요청 액션입니다.' }, { status: 400 });
    }

    const actionData = parsedAction.data;

    switch (actionData.action) {
      case 'CREATE_PROJECT': {
        const project = await createProject({ adminDb, company_code: cc, userData, input: actionData });
        return NextResponse.json({ success: true, project }, { status: 201 });
      }
      case 'UPDATE_PROJECT': {
        const project = await updateProject({ adminDb, company_code: cc, userData, input: actionData });
        return NextResponse.json({ success: true, project });
      }
      case 'TRANSITION_STATUS': {
        const project = await transitionProjectStatus({ adminDb, company_code: cc, userData, input: actionData });
        return NextResponse.json({ success: true, project });
      }
      case 'UPDATE_MILESTONE': {
        const project = await updateMilestone({ adminDb, company_code: cc, userData, input: actionData });
        return NextResponse.json({ success: true, project });
      }
    }
  } catch (err: unknown) {
    const status = typeof (err as { status?: unknown })?.status === 'number' ? (err as { status: number }).status : 500;
    return apiError(err, '프로젝트 처리 중 오류가 발생했습니다.', status);
  }
}
