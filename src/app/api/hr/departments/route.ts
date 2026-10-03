import { apiError } from '@/lib/apiErrorResponse';
import { NextRequest, NextResponse } from 'next/server';
import { verifyUser } from '@/lib/api-auth';
import { handleCreateDepartment, handleUpdateDepartment, handleUpdateAllowedModules } from './createUpdateDept';
import { handleDeleteDepartment, handleAssignMembers } from './deleteAssignDept';

/**
 * POST /api/hr/departments
 * Action Type: CREATE | UPDATE | DELETE | ASSIGN_MEMBERS | UPDATE_ALLOWED_MODULES
 */
export async function POST(req: NextRequest) {
  try {
    const authResult = await verifyUser(req);
    if (authResult.error || !authResult.userData) {
      return NextResponse.json({ error: authResult.error || 'Unauthorized' }, { status: authResult.status || 401 });
    }
    if (!authResult.userData.company_code) {
      return NextResponse.json({ error: 'Unauthorized' }, { status: 401 });
    }

    const { uid: authUid, userData } = authResult;
    const ctx = {
      authUid: authUid || '',
      company_code: userData.company_code,
      userRole: (userData.role as string | undefined) || '',
      userRank: (userData.rank as string | undefined) || '',
      userBranch: ((userData.branch_code || userData.branch || '') as string) || undefined,
    };

    const body = await req.json();
    const { action } = body;

    if (!action) {
      return NextResponse.json({ error: 'action parameter is required' }, { status: 400 });
    }

    switch (action) {
      case 'CREATE': {
        const res = await handleCreateDepartment(body, ctx);
        return NextResponse.json(res.data, { status: res.status });
      }
      case 'UPDATE': {
        const res = await handleUpdateDepartment(body, ctx);
        return NextResponse.json(res.data, { status: res.status });
      }
      case 'UPDATE_ALLOWED_MODULES': {
        const res = await handleUpdateAllowedModules(body, ctx);
        return NextResponse.json(res.data, { status: res.status });
      }
      case 'DELETE': {
        const res = await handleDeleteDepartment(body, ctx);
        return NextResponse.json(res.data, { status: res.status });
      }
      case 'ASSIGN_MEMBERS': {
        const res = await handleAssignMembers(body, ctx);
        return NextResponse.json(res.data, { status: res.status });
      }
      default:
        return NextResponse.json({ error: `Unknown action: ${action}` }, { status: 400 });
    }
  } catch (error: any) {
    return apiError(error);
  }
}
