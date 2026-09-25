import { apiError } from '@/lib/apiErrorResponse';
import { NextResponse, NextRequest } from 'next/server';
import { getAdminDb } from '@/lib/firebase-admin';
import { verifyUser } from '@/lib/api-auth';
import { FieldValue } from 'firebase-admin/firestore';
import { checkWritePermission } from '@/utils/permissions';
import { toKstDateString, toKstYearMonth } from '@/lib/kst';
import { BudgetQuerySchema, BudgetAllocationInputSchema } from '@/validators/budget.schema';
import { loadPolicy, loadYearJournals, resolveViewScope } from '@/services/budget/budgetActuals';
import { summarizeBudgets } from '@/lib/finance/budgetControl';
import { isHqBranch } from '@/lib/branch/isHqBranch';
import { logWORMEvent } from '@/lib/audit/wormLogger';

export async function GET(req: NextRequest) {
  try {
    const authResult = await verifyUser(req);
    if (authResult.error || !authResult.userData?.company_code) {
      return NextResponse.json({ error: authResult.error || 'Unauthorized' }, { status: authResult.status || 401 });
    }
    const cc = authResult.userData.company_code;
    const { searchParams } = new URL(req.url);
    const parseResult = BudgetQuerySchema.safeParse({ year: searchParams.get('year') || undefined, month: searchParams.get('month') || undefined });
    if (!parseResult.success) return NextResponse.json({ error: 'Invalid input', code: 'INVALID_INPUT' }, { status: 400 });

    const currentKstYear = toKstDateString().slice(0, 4);
    const year = parseResult.data.year || currentKstYear;
    const month = parseResult.data.month || (year === currentKstYear ? toKstYearMonth() : `${year}-12`);
    if (month.slice(0, 4) !== year) return NextResponse.json({ error: 'Year and month mismatch', code: 'INVALID_INPUT' }, { status: 400 });

    const db = getAdminDb();
    const deptSnap = await db.collection('Companies').doc(cc).collection('Departments').get();
    const departments = deptSnap.docs.map(d => ({ id: d.id, ...d.data() }));

    const scope = await resolveViewScope(authResult.uid, authResult.userData, departments, db, cc);
    const { policy } = await loadPolicy(db, cc);

    const budgetSnap = await db.collection('Companies').doc(cc).collection('Budgets').where('year', '==', year).get();
    let budgetDocs = budgetSnap.docs.map(d => ({ id: d.id, ...d.data() })) as any[];
    budgetDocs = budgetDocs.filter(b => !b.superseded_by);

    if (scope.kind === 'BRANCH' && scope.deptIds) {
      budgetDocs = budgetDocs.filter(b => b.dept_id && scope.deptIds!.has(b.dept_id));
    } else if (scope.kind === 'DEPTS' && scope.deptIds) {
      budgetDocs = budgetDocs.filter(b => b.dept_id && scope.deptIds!.has(b.dept_id));
    }

    const journals = await loadYearJournals(db, cc, year);
    const summary = summarizeBudgets({
      year, month, scope: scope.kind, canWrite: scope.canWrite, policy, lines: budgetDocs, journals, departments,
      branch: scope.kind === 'BRANCH' ? scope.branch : undefined,
    });
    return NextResponse.json(summary);
  } catch (error: any) {
    if (error.statusCode) return NextResponse.json({ error: '접근 권한이 없습니다', code: error.code || 'FORBIDDEN' }, { status: error.statusCode });
    return apiError(error);
  }
}

export async function POST(req: NextRequest) {
  try {
    const authResult = await verifyUser(req);
    if (authResult.error || !authResult.userData?.company_code) {
      return NextResponse.json({ error: authResult.error || 'Unauthorized' }, { status: authResult.status || 401 });
    }
    const cc = authResult.userData.company_code, uid = authResult.uid, db = getAdminDb();
    const parseResult = BudgetAllocationInputSchema.safeParse(await req.json());
    if (!parseResult.success) return NextResponse.json({ error: 'Invalid input', code: 'INVALID_INPUT' }, { status: 400 });

    const { year, dept_id, total_allocated, block_from_pct, account_limits } = parseResult.data;
    if (!(await checkWritePermission(uid, cc, 'canWriteFinance', db))) {
      return NextResponse.json({ error: 'Permission denied', code: 'FORBIDDEN' }, { status: 403 });
    }

    const { policy } = await loadPolicy(db, cc);
    const ctrlSet = new Set(policy.controlled_accounts);
    for (const code of Object.keys(account_limits)) {
      if (!ctrlSet.has(code)) return NextResponse.json({ error: 'Account not controlled', code: 'ACCOUNT_NOT_CONTROLLED' }, { status: 400 });
    }

    let deptName = '전사 공통', deptBranch: string | null = null;
    const targetDocId = `${year}_${dept_id}`;
    const budgetCol = db.collection('Companies').doc(cc).collection('Budgets');
    const targetRef = budgetCol.doc(targetDocId);

    if (dept_id !== 'COMMON') {
      const deptSnap = await db.collection('Companies').doc(cc).collection('Departments').doc(dept_id).get();
      if (!deptSnap.exists) return NextResponse.json({ error: 'Department not found', code: 'DEPT_NOT_FOUND' }, { status: 404 });
      const deptData = deptSnap.data() || {};
      deptName = deptData.dept_name || deptData.name || dept_id;
      deptBranch = deptData.branch || null;

      const userBranch = authResult.userData.branch;
      if (userBranch && !(authResult.userData.custom_permissions as any)?.canViewAllBranches) {
        const isHq = isHqBranch(userBranch);
        if (!isHq && deptBranch && deptBranch.trim().toLowerCase() !== userBranch.trim().toLowerCase()) {
          return NextResponse.json({ error: 'Branch forbidden', code: 'FORBIDDEN' }, { status: 403 });
        }
      }
    }

    let adoptedId: string | null = null, isCreated = false, beforeState: any = null;

    await db.runTransaction(async tx => {
      adoptedId = null;
      isCreated = false;
      beforeState = null;

      const docSnap = await tx.get(targetRef);
      let legacyDocToAdopt: FirebaseFirestore.DocumentSnapshot | null = null;

      if (docSnap.exists) {
        beforeState = docSnap.data();
      } else {
        isCreated = true;
        const legacySnap = await tx.get(budgetCol.where('year', '==', year));
        const matchingLegacy = legacySnap.docs.filter(ld => {
          const lData = ld.data();
          return !lData.dept_id && !lData.superseded_by && (lData.department || '').trim() === deptName.trim();
        });
        if (matchingLegacy.length > 0) {
          matchingLegacy.sort((a, b) => {
            const tA = (a.data().created_at || '').toString();
            const tB = (b.data().created_at || '').toString();
            return tA.localeCompare(tB);
          });
          legacyDocToAdopt = matchingLegacy[0];
        }
      }

      const payload: Record<string, any> = {
        year, dept_id, department: deptName, branch: deptBranch, total_allocated, block_from_pct, account_limits,
        updated_at: FieldValue.serverTimestamp(), updated_by: uid,
      };
      if (!docSnap.exists) {
        payload.created_at = FieldValue.serverTimestamp();
        payload.created_by = uid;
      }
      tx.set(targetRef, payload, { mergeFields: Object.keys(payload) });

      if (legacyDocToAdopt) {
        adoptedId = legacyDocToAdopt.id;
        tx.update(legacyDocToAdopt.ref, { superseded_by: targetDocId });
      }
    });

    await logWORMEvent({
      company_code: cc, operator_uid: uid, actionType: isCreated ? 'CREATE' : 'UPDATE', targetModule: 'BUDGET_ALLOCATION',
      targetId: targetDocId, before_state: beforeState, after_state: { year, dept_id, total_allocated, block_from_pct, account_limits },
    }).catch(e => console.error('WORM log error:', e));

    return NextResponse.json({ success: true, id: targetDocId, created: isCreated, adopted: adoptedId });
  } catch (error: any) {
    return apiError(error);
  }
}
