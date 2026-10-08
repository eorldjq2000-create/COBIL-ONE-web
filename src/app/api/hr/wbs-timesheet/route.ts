import { NextRequest, NextResponse } from 'next/server';
import { getAdminDb } from '@/lib/firebase-admin';
import { verifyUser } from '@/lib/api-auth';
import { RankType, RankWeight } from '@/constants/rankWeight';
import { checkViewPermission, checkWritePermission, canManageHrServer } from '@/utils/permissions/serverPermissions';
import { apiError } from '@/lib/apiErrorResponse';
import { WbsActionSchema } from '@/validators/wbsTimesheet.schema';
import { readBranchSwitch, scopeAdminQuery } from '@/lib/branch/serverScope';
import { branchScope } from '@/lib/branch/branchScope';

const getKstIso = () => new Date(Date.now() + 9 * 3600000).toISOString().replace('Z', '+09:00');

async function checkIsManager(uid: string, cc: string, userData: any, adminDb: any): Promise<boolean> {
  if (userData.role === 'master' || userData.role === 'admin') return true;
  const rank = (userData.rank && Object.prototype.hasOwnProperty.call(RankWeight, userData.rank)) ? (userData.rank as RankType) : null;
  if (rank && RankWeight[rank] >= RankWeight['팀장']) return true;
  if (await checkViewPermission(uid, cc, 'canViewHR', adminDb, userData).catch(() => false)) return true;
  if (await checkWritePermission(uid, cc, 'canWriteProduction', adminDb).catch(() => false)) return true;
  return false;
}

async function checkIsWbsWriter(uid: string, cc: string, userData: any, adminDb: any): Promise<boolean> {
  if (userData.role === 'master' || userData.role === 'admin') return true;
  const rank = (userData.rank && Object.prototype.hasOwnProperty.call(RankWeight, userData.rank)) ? (userData.rank as RankType) : null;
  if (rank && RankWeight[rank] >= RankWeight['팀장']) return true;
  if (canManageHrServer(userData)) return true;
  if (await checkWritePermission(uid, cc, 'canWriteProduction', adminDb).catch(() => false)) return true;
  return false;
}

export async function GET(request: NextRequest) {
  try {
    const auth = await verifyUser(request);
    if ('error' in auth || !auth.uid || !auth.userData) {
      return NextResponse.json({ error: auth.error || '인증이 필요합니다' }, { status: auth.status || 401 });
    }
    const { uid, userData } = auth;
    const cc = userData.company_code;
    if (!cc) return NextResponse.json({ error: '소속 회사 코드가 없습니다' }, { status: 400 });

    const adminDb = getAdminDb();
    const switchOn = await readBranchSwitch(adminDb, cc);
    const scope = branchScope(userData, switchOn);
    const isManager = await checkIsManager(uid, cc, userData, adminDb);

    const pCol = adminDb.collection('Companies').doc(cc).collection('Projects');
    const pQuery = scope === 'ALL' ? pCol : scopeAdminQuery(pCol, scope);
    const pSnap = await pQuery.get();
    const projects = pSnap.docs.map(doc => {
      const d = doc.data();
      const budget = typeof d.budget === 'number' ? d.budget : (typeof d.total_budget === 'number' ? d.total_budget : null);
      return { id: doc.id, project_name: d.project_name || d.name || '프로젝트', budget: isManager ? budget : null };
    });

    const tRef = adminDb.collection('Companies').doc(cc).collection('Timesheets');
    const tSnap = isManager ? await tRef.get() : await tRef.where('assignee_uid', '==', uid).get();
    const tasks = tSnap.docs.map(d => ({ id: d.id, ...d.data() }))
      .sort((a: any, b: any) => (b.created_at || '').localeCompare(a.created_at || ''));

    return NextResponse.json({ success: true, projects, tasks });
  } catch (error: unknown) {
    return apiError(error);
  }
}

export async function POST(request: NextRequest) {
  try {
    const auth = await verifyUser(request);
    if ('error' in auth || !auth.uid || !auth.userData) {
      return NextResponse.json({ error: auth.error || '인증이 필요합니다' }, { status: auth.status || 401 });
    }
    const { uid, userData } = auth;
    const cc = userData.company_code;
    if (!cc) return NextResponse.json({ error: '소속 회사 코드가 없습니다' }, { status: 400 });

    const body = await request.json().catch(() => null);
    const parsed = WbsActionSchema.safeParse(body);
    if (!parsed.success) {
      return NextResponse.json({ error: parsed.error.issues[0]?.message || '유효성 검증 실패' }, { status: 400 });
    }
    const actionData = parsed.data;
    const adminDb = getAdminDb();
    const isManager = await checkIsWbsWriter(uid, cc, userData, adminDb);
    const nowKst = getKstIso();

    if (actionData.action === 'CREATE_TASK') {
      if (!isManager) return NextResponse.json({ error: '작업 생성 권한이 없습니다 (팀장 이상)' }, { status: 403 });
      const aDoc = await adminDb.collection('Users').doc(actionData.assignee_uid).get();
      if (!aDoc.exists) return NextResponse.json({ error: '담당자 직원을 찾을 수 없습니다' }, { status: 404 });
      const aData = aDoc.data();
      if (aData?.company_code !== cc) return NextResponse.json({ error: '소속 회사의 직원만 지정할 수 있습니다' }, { status: 403 });

      const tRef = adminDb.collection('Companies').doc(cc).collection('Timesheets').doc();
      const newTask = {
        project_id: actionData.project_id, project_name: actionData.project_name, task_name: actionData.task_name,
        assignee_uid: actionData.assignee_uid, assignee_name: aData?.user_name || aData?.name || '담당자',
        planned_hours: actionData.planned_hours, actual_hours: 0, status: 'OPEN' as const,
        created_by: uid, created_at: nowKst, approved_by: null, approved_at: null,
      };
      await tRef.set(newTask);
      return NextResponse.json({ success: true, task: { id: tRef.id, ...newTask } }, { status: 201 });
    }

    const tRef = adminDb.collection('Companies').doc(cc).collection('Timesheets').doc(actionData.task_id);
    const tDoc = await tRef.get();
    if (!tDoc.exists) return NextResponse.json({ error: '작업을 찾을 수 없습니다' }, { status: 404 });
    const task = tDoc.data()!;

    if (actionData.action === 'LOG_HOURS') {
      if (task.assignee_uid !== uid) return NextResponse.json({ error: '본인에게 할당된 작업에만 공수를 기록할 수 있습니다' }, { status: 403 });
      if (task.status === 'APPROVED') return NextResponse.json({ error: '이미 승인 완료된 작업입니다' }, { status: 409 });
      const updated = (typeof task.actual_hours === 'number' ? task.actual_hours : 0) + actionData.hours;
      await tRef.update({ actual_hours: updated });
      return NextResponse.json({ success: true, actual_hours: updated });
    }

    if (actionData.action === 'SUBMIT') {
      if (task.assignee_uid !== uid) return NextResponse.json({ error: '본인에게 할당된 작업만 제출할 수 있습니다' }, { status: 403 });
      if (task.status === 'APPROVED') return NextResponse.json({ error: '이미 승인 완료된 작업입니다' }, { status: 409 });
      await tRef.update({ status: 'SUBMITTED' });
      return NextResponse.json({ success: true });
    }

    if (actionData.action === 'APPROVE') {
      if (!isManager) return NextResponse.json({ error: '공수 승인 권한이 없습니다 (팀장 이상)' }, { status: 403 });
      if (task.status !== 'SUBMITTED') return NextResponse.json({ error: 'SUBMITTED 상태인 작업만 승인할 수 있습니다' }, { status: 409 });
      await tRef.update({ status: 'APPROVED', approved_by: uid, approved_at: nowKst });
      return NextResponse.json({ success: true });
    }

    return NextResponse.json({ error: '알 수 없는 요청입니다' }, { status: 400 });
  } catch (error: unknown) {
    return apiError(error);
  }
}
