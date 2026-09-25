import { apiError } from '@/lib/apiErrorResponse';
import { NextResponse, NextRequest } from 'next/server';
import { getAdminDb } from '@/lib/firebase-admin';
import { verifyUser } from '@/lib/api-auth';
import { FieldValue } from 'firebase-admin/firestore';
import { checkWritePermission } from '@/utils/permissions';
import { BudgetEntriesQuerySchema, BudgetEntriesActionSchema } from '@/validators/budget.schema';
import { resolveViewScope, loadPolicy } from '@/services/budget/budgetActuals';
import { get8xxNetLines, isJournalCountable, isJournalPending } from '@/lib/finance/budgetControl';
import { findAccount } from '@/lib/finance/accountChart';
import { logWORMEvent } from '@/lib/audit/wormLogger';

export async function GET(req: NextRequest) {
  try {
    const authResult = await verifyUser(req);
    if (authResult.error || !authResult.userData?.company_code) {
      return NextResponse.json({ error: authResult.error || 'Unauthorized' }, { status: authResult.status || 401 });
    }
    const cc = authResult.userData.company_code;
    const { searchParams } = new URL(req.url);
    const parseResult = BudgetEntriesQuerySchema.safeParse({
      year: searchParams.get('year') || undefined,
      department_id: searchParams.get('department_id') || undefined,
      unassigned: searchParams.get('unassigned') || undefined,
      post_review: searchParams.get('post_review') || undefined,
      pending: searchParams.get('pending') || undefined,
    });
    if (!parseResult.success) {
      return NextResponse.json({ error: 'Invalid query filters', code: 'INVALID_INPUT' }, { status: 400 });
    }
    const { year, department_id, unassigned, post_review, pending } = parseResult.data;
    const db = getAdminDb();
    const deptSnap = await db.collection('Companies').doc(cc).collection('Departments').get();
    const departments = deptSnap.docs.map(d => ({ id: d.id, ...d.data() }));
    const deptMap = new Map(departments.map(d => [d.id, d]));
    const scope = await resolveViewScope(authResult.uid, authResult.userData, departments, db, cc);
    const isFinance = scope.kind === 'ALL' || scope.kind === 'BRANCH' || scope.canWrite;

    if ((unassigned || post_review || pending) && !isFinance) {
      return NextResponse.json({ error: 'Permission denied', code: 'FORBIDDEN' }, { status: 403 });
    }
    if (department_id) {
      const allowed = department_id === 'COMMON' ? (scope.kind === 'ALL' || scope.canWrite) : (!scope.deptIds || scope.deptIds.has(department_id));
      if (!allowed) return NextResponse.json({ error: 'Permission denied', code: 'FORBIDDEN' }, { status: 403 });
    }

    const { policy } = await loadPolicy(db, cc), ctrlSet = new Set(policy.controlled_accounts);
    const jCol = db.collection('Companies').doc(cc).collection('JournalEntries');
    let rawDocs: FirebaseFirestore.QueryDocumentSnapshot[];

    if (department_id) {
      rawDocs = (await jCol.where('department_id', '==', department_id).get()).docs.filter(d => (d.data().date || '').startsWith(year));
    } else if (post_review) {
      rawDocs = (await jCol.where('post_review', '==', 'PENDING').get()).docs.filter(d => (d.data().date || '').startsWith(year));
    } else {
      rawDocs = (await jCol.where('date', '>=', `${year}-01-01`).where('date', '<=', `${year}-12-31`).get()).docs;
    }
    if (scope.kind === 'BRANCH' && scope.branch) {
      const tb = scope.branch.trim().toLowerCase();
      rawDocs = rawDocs.filter(d => (d.data().branch || '').trim().toLowerCase() === tb);
    }

    const budgetSnap = await db.collection('Companies').doc(cc).collection('Budgets').where('year', '==', year).get();
    const budgetDepts = new Set(budgetSnap.docs.map(d => d.data().dept_id).filter(Boolean));
    const rows: any[] = [];

    for (const doc of rawDocs) {
      const d = doc.data(), netLines = get8xxNetLines(d.lines);
      if (netLines.length === 0) continue;
      if (pending && !isJournalPending(d.status)) continue;
      if (!pending && !isJournalCountable(d.status)) continue;

      if (unassigned) {
        const dId = d.department_id ?? null;
        let isUn = !dId, r: 'NO_DEPARTMENT' | 'UNKNOWN_DEPARTMENT' | 'NO_BUDGET_FOR_YEAR' = 'NO_DEPARTMENT';
        if (dId && dId !== 'COMMON' && !deptMap.has(dId)) { isUn = true; r = 'UNKNOWN_DEPARTMENT'; }
        else if (dId && !budgetDepts.has(dId)) { isUn = true; r = 'NO_BUDGET_FOR_YEAR'; }
        if (!isUn) continue;
        for (const l of netLines) {
          if (!ctrlSet.has(l.code) || l.net === 0) continue;
          rows.push({
            journal_id: doc.id, date: d.date, description: d.description || '', source: d.source || '',
            status: d.status || 'POSTED', account_code: l.code, account_name: findAccount(l.code)?.name || l.code,
            amount: l.net, department_id: dId, reason: r, receipt_url: d.receipt_url || null, created_by: d.created_by || null,
          });
        }
      } else {
        for (const l of netLines) {
          if (l.net === 0) continue;
          rows.push({
            journal_id: doc.id, date: d.date, description: d.description || '', source: d.source || '',
            status: d.status || 'POSTED', account_code: l.code, account_name: findAccount(l.code)?.name || l.code,
            amount: l.net, department_id: d.department_id ?? null, receipt_url: d.receipt_url || null, created_by: d.created_by || null,
          });
        }
      }
    }
    return NextResponse.json({ entries: rows.slice(0, 200), truncated: rows.length > 200 });
  } catch (error: any) {
    if (error.statusCode) return NextResponse.json({ error: '요청 권한이 없습니다', code: error.code || 'FORBIDDEN' }, { status: error.statusCode });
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
    if (!(await checkWritePermission(uid, cc, 'canWriteFinance', db))) {
      return NextResponse.json({ error: 'Permission denied', code: 'FORBIDDEN' }, { status: 403 });
    }
    const parseResult = BudgetEntriesActionSchema.safeParse(await req.json());
    if (!parseResult.success) return NextResponse.json({ error: 'Invalid input', code: 'INVALID_INPUT' }, { status: 400 });

    const deptSnap = await db.collection('Companies').doc(cc).collection('Departments').get();
    const departments = deptSnap.docs.map(d => ({ id: d.id, ...d.data() }));
    const deptMap = new Map(departments.map(d => [d.id, d as any]));
    const scope = await resolveViewScope(uid, authResult.userData, departments, db, cc);
    const act = parseResult.data, jCol = db.collection('Companies').doc(cc).collection('JournalEntries');

    if (act.action === 'ASSIGN') {
      if (act.department_id && act.department_id !== 'COMMON') {
        const dSnap = await db.collection('Companies').doc(cc).collection('Departments').doc(act.department_id).get();
        if (!dSnap.exists) return NextResponse.json({ error: 'Department not found', code: 'DEPT_NOT_FOUND' }, { status: 404 });
      }
      if (scope.kind === 'BRANCH') {
        const invalidBranch = act.department_id === 'COMMON' || (act.department_id && (!scope.deptIds || !scope.deptIds.has(act.department_id)));
        if (invalidBranch) return NextResponse.json({ error: 'Entries not assignable', code: 'ENTRY_NOT_ASSIGNABLE', invalid_ids: act.journal_ids }, { status: 400 });
      }
      const snaps = await Promise.all(act.journal_ids.map(id => jCol.doc(id).get()));
      const inv: string[] = [];
      snaps.forEach((s, i) => {
        const d = s.data();
        if (!s.exists || d?.status === 'VOID' || d?.status === 'REJECTED' || get8xxNetLines(d?.lines).length === 0) { inv.push(act.journal_ids[i]); return; }
        if (scope.kind === 'BRANCH' && scope.branch) {
          const tb = scope.branch.trim().toLowerCase(), jBranch = (d?.branch || (d?.department_id ? deptMap.get(d.department_id)?.branch : null) || '').trim().toLowerCase();
          if (jBranch !== tb) inv.push(act.journal_ids[i]);
        }
      });
      if (inv.length > 0) return NextResponse.json({ error: 'Entries not assignable', code: 'ENTRY_NOT_ASSIGNABLE', invalid_ids: inv }, { status: 400 });

      let moved = 0, skippedSame = 0;
      const batch = db.batch();
      snaps.forEach(s => {
        if ((s.data()?.department_id ?? null) === act.department_id) skippedSame++;
        else { batch.update(s.ref, { department_id: act.department_id, department_assigned_by: uid, department_assigned_at: FieldValue.serverTimestamp() }); moved++; }
      });
      if (moved > 0) await batch.commit();

      await logWORMEvent({
        company_code: cc, operator_uid: uid, actionType: 'UPDATE', targetModule: 'BUDGET_ASSIGN',
        targetId: act.department_id || 'UNASSIGNED', after_state: { moved, skipped_same: skippedSame, count: act.journal_ids.length },
      }).catch(e => console.error('WORM log error:', e));

      return NextResponse.json({ moved, skipped_same: skippedSame });
    }
    // MARK_REVIEWED
    const snaps = await Promise.all(act.journal_ids.map(id => jCol.doc(id).get()));
    const inv: string[] = [];
    snaps.forEach((s, i) => {
      const d = s.data();
      if (!s.exists) { inv.push(act.journal_ids[i]); return; }
      if (scope.kind === 'BRANCH' && scope.branch) {
        const tb = scope.branch.trim().toLowerCase(), jBranch = (d?.branch || (d?.department_id ? deptMap.get(d.department_id)?.branch : null) || '').trim().toLowerCase();
        if (jBranch !== tb) inv.push(act.journal_ids[i]);
      }
    });
    if (inv.length > 0) return NextResponse.json({ error: 'Entries not assignable', code: 'ENTRY_NOT_ASSIGNABLE', invalid_ids: inv }, { status: 400 });

    const batch = db.batch();
    let reviewed = 0;
    snaps.forEach(s => {
      if (s.exists) { batch.update(s.ref, { post_review: 'DONE', post_reviewed_by: uid, post_reviewed_at: FieldValue.serverTimestamp() }); reviewed++; }
    });
    if (reviewed > 0) await batch.commit();

    await logWORMEvent({
      company_code: cc, operator_uid: uid, actionType: 'UPDATE', targetModule: 'BUDGET_POST_REVIEW',
      targetId: 'post_review', after_state: { reviewed },
    }).catch(e => console.error('WORM log error:', e));

    return NextResponse.json({ reviewed });
  } catch (error: any) {
    return apiError(error);
  }
}
