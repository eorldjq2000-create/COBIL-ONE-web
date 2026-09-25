import { apiError } from '@/lib/apiErrorResponse';
import { NextResponse, NextRequest } from 'next/server';
import { getAdminDb } from '@/lib/firebase-admin';
import { verifyUser } from '@/lib/api-auth';
import { FieldValue } from 'firebase-admin/firestore';
import { checkWritePermission } from '@/utils/permissions';
import { loadPolicy } from '@/services/budget/budgetActuals';
import { BudgetPolicyPutSchema } from '@/validators/budget.schema';
import { isHqBranch } from '@/lib/branch/isHqBranch';
import { logWORMEvent } from '@/lib/audit/wormLogger';

export async function GET(req: NextRequest) {
  try {
    const authResult = await verifyUser(req);
    if (authResult.error || !authResult.userData?.company_code) {
      return NextResponse.json({ error: authResult.error || 'Unauthorized' }, { status: authResult.status || 401 });
    }

    const cc = authResult.userData.company_code;
    const uid = authResult.uid;
    const db = getAdminDb();

    const { policy, isDefault } = await loadPolicy(db, cc);

    const deptSnap = await db.collection('Companies').doc(cc).collection('Departments').get();
    const allDepts = deptSnap.docs.map(d => {
      const data = d.data();
      return { id: d.id, name: data.dept_name || data.name || d.id, branch: data.branch || null };
    });

    const canWrite = await checkWritePermission(uid, cc, 'canWriteFinance', db);
    const userBranch = authResult.userData.branch;
    const canViewAll = !!(authResult.userData.custom_permissions as any)?.canViewAllBranches;
    const isHq = isHqBranch(userBranch) || canViewAll;

    let eligibleDepts: Array<{ id: string; name: string; branch: string | null }> = [];
    if (canWrite) {
      if (isHq) {
        eligibleDepts = [...allDepts, { id: 'COMMON', name: '전사 공통', branch: null }];
      } else if (userBranch) {
        const tb = userBranch.trim().toLowerCase();
        eligibleDepts = allDepts.filter(d => d.branch && d.branch.trim().toLowerCase() === tb);
        eligibleDepts.push({ id: 'COMMON', name: '전사 공통', branch: null });
      }
    } else {
      const myDeptIds = new Set<string>();
      if (Array.isArray(authResult.userData.dept_ids)) {
        authResult.userData.dept_ids.forEach((id: string) => myDeptIds.add(id));
      }
      if (typeof authResult.userData.dept_id === 'string') myDeptIds.add(authResult.userData.dept_id);
      eligibleDepts = allDepts.filter(d => myDeptIds.has(d.id));
    }

    const myDirectDeptIds = new Set<string>();
    if (Array.isArray(authResult.userData.dept_ids)) {
      authResult.userData.dept_ids.forEach((id: string) => myDirectDeptIds.add(id));
    }
    if (typeof authResult.userData.dept_id === 'string') myDirectDeptIds.add(authResult.userData.dept_id);
    const validMyDirect = allDepts.filter(d => myDirectDeptIds.has(d.id));
    const suggestedId = validMyDirect.length === 1 ? validMyDirect[0].id : null;

    return NextResponse.json({
      policy: {
        controlled_accounts: policy.controlled_accounts,
        quick_expense: policy.quick_expense,
        is_default: isDefault,
      },
      me: {
        departments: eligibleDepts,
        can_choose_any: canWrite,
        suggested_id: suggestedId,
      },
    });
  } catch (error: any) {
    return apiError(error);
  }
}

export async function PUT(req: NextRequest) {
  try {
    const authResult = await verifyUser(req);
    if (authResult.error || !authResult.userData?.company_code) {
      return NextResponse.json({ error: authResult.error || 'Unauthorized' }, { status: authResult.status || 401 });
    }

    const cc = authResult.userData.company_code;
    const uid = authResult.uid;
    const db = getAdminDb();

    const canWrite = await checkWritePermission(uid, cc, 'canWriteFinance', db);
    if (!canWrite) {
      return NextResponse.json({ error: 'Permission denied', code: 'FORBIDDEN' }, { status: 403 });
    }

    const body = await req.json();
    const parseResult = BudgetPolicyPutSchema.safeParse(body);
    if (!parseResult.success) {
      return NextResponse.json({ error: 'Invalid input', code: 'INVALID_INPUT' }, { status: 400 });
    }

    const { controlled_accounts, quick_expense } = parseResult.data;
    const policyRef = db.collection('Companies').doc(cc).collection('Settings').doc('budget_policy');
    const prevSnap = await policyRef.get();
    const beforeState = prevSnap.exists ? prevSnap.data() : null;

    await policyRef.set({
      controlled_accounts,
      quick_expense,
      updated_at: FieldValue.serverTimestamp(),
      updated_by: uid,
    });

    await logWORMEvent({
      company_code: cc,
      operator_uid: uid,
      actionType: beforeState ? 'UPDATE' : 'CREATE',
      targetModule: 'BUDGET_POLICY',
      targetId: 'budget_policy',
      before_state: beforeState,
      after_state: { controlled_accounts, quick_expense },
    }).catch(e => console.error('WORM log error:', e));

    return NextResponse.json({ success: true });
  } catch (error: any) {
    return apiError(error);
  }
}
